// The plugin's own worker: it turns the panel's workspace id into a local path and runs git
// there (src/git.ts). Orca transpiles this file when it loads, so there is no build step.
import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
import { strings, type Text } from './copy'
import { checkout, isWorkTree, merge, previewMerge, readBranches, readState, rebase } from './git'
import type {
  Branch,
  BranchActionResult,
  BranchListing,
  Failure,
  MergePreview,
  RepoState
} from './protocol'

/** A path only the WSL side can run git in; the worker runs on this computer. */
const WSL_PATH = /^[\\/]{2}wsl(?:\$|\.localhost)[\\/]/i

function failure(code: string, message: string): Failure {
  return { ok: false, code, message }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type Resolved = { ok: true; path: string } | Failure
type Prepared =
  | {
      ok: true
      path: string
      state: RepoState
      branch: Branch
      localNames: ReadonlySet<string>
    }
  | Failure

async function resolveWorkspace(
  orca: OrcaWorkerApi,
  workspaceId: string,
  text: Text,
  signal: AbortSignal
): Promise<Resolved> {
  const { workspaces, truncated } = await orca.host.call('workspace.list', {}, { signal })
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId)
  if (!workspace) {
    return failure(
      'workspace_not_found',
      truncated ? text.workspaceTruncated : text.workspaceNotFound(workspaceId)
    )
  }
  if (
    (workspace.hostId !== null && workspace.hostId !== 'local') ||
    WSL_PATH.test(workspace.path)
  ) {
    return failure('unsupported_host', text.unsupportedHost)
  }
  if (!(await isWorkTree(workspace.path, signal))) {
    return failure('not_a_repository', text.notARepository(workspace.path))
  }
  return { ok: true, path: workspace.path }
}

/** Why an action is refused, or null when the worker may run it. */
function refusal(state: RepoState, branch: Branch, text: Text): Failure | null {
  if (branch.current) {
    return failure('same_branch', text.sameBranch(branch.name))
  }
  if (state.current === null) {
    return failure('detached_head', text.detached(state.detachedAt ?? ''))
  }
  if (state.operation !== null) {
    return failure('operation_in_progress', text.operationPaused(text.operation(state.operation)))
  }
  return null
}

/** Only a ref git itself just listed is ever passed to git. */
async function prepare(
  orca: OrcaWorkerApi,
  workspaceId: string,
  ref: string,
  text: Text,
  signal: AbortSignal
): Promise<Prepared> {
  const resolved = await resolveWorkspace(orca, workspaceId, text, signal)
  if (!resolved.ok) {
    return resolved
  }
  const [state, { local, remotes }] = await Promise.all([
    readState(resolved.path, signal),
    readBranches(resolved.path, signal)
  ])
  const branch = [...local, ...remotes.flatMap((remote) => remote.branches)].find(
    (candidate) => candidate.ref === ref
  )
  if (!branch) {
    return failure('unknown_branch', text.unknownBranch(ref))
  }
  return {
    ok: true,
    path: resolved.path,
    state,
    branch,
    localNames: new Set(local.map((b) => b.name))
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle(
    'branches.list',
    async ({ workspaceId, locale }, { signal }): Promise<BranchListing> => {
      try {
        const resolved = await resolveWorkspace(orca, workspaceId, strings(locale), signal)
        if (!resolved.ok) {
          return resolved
        }
        const [state, branches] = await Promise.all([
          readState(resolved.path, signal),
          readBranches(resolved.path, signal)
        ])
        return { ok: true, path: resolved.path, state, ...branches }
      } catch (error) {
        return failure('failed', messageOf(error))
      }
    }
  )

  orca.panels.handle(
    'branch.preview',
    async ({ workspaceId, ref, locale }, { signal }): Promise<MergePreview> => {
      try {
        const text = strings(locale)
        const prepared = await prepare(orca, workspaceId, ref, text, signal)
        if (!prepared.ok) {
          return prepared
        }
        if (prepared.state.current === null) {
          return failure('detached_head', text.detached(prepared.state.detachedAt ?? ''))
        }
        const status = await previewMerge(prepared.path, prepared.state.current, ref, signal)
        return { ok: true, status }
      } catch (error) {
        return failure('failed', messageOf(error))
      }
    }
  )

  const action =
    (
      run: (
        path: string,
        prepared: Extract<Prepared, { ok: true }>,
        text: Text,
        signal: AbortSignal
      ) => Promise<BranchActionResult>
    ) =>
    async (
      { workspaceId, ref, locale }: { workspaceId: string; ref: string; locale: string },
      { signal }: PanelRequestContext
    ): Promise<BranchActionResult> => {
      try {
        const text = strings(locale)
        const prepared = await prepare(orca, workspaceId, ref, text, signal)
        if (!prepared.ok) {
          return prepared
        }
        return (
          refusal(prepared.state, prepared.branch, text) ??
          (await run(prepared.path, prepared, text, signal))
        )
      } catch (error) {
        return failure('failed', messageOf(error))
      }
    }

  orca.panels.handle(
    'branch.merge',
    action((path, { state, branch }, text, signal) => merge(path, state, branch.ref, text, signal))
  )
  orca.panels.handle(
    'branch.rebase',
    action((path, { state, branch }, text, signal) => rebase(path, state, branch.ref, text, signal))
  )
  orca.panels.handle(
    'branch.checkout',
    action((path, { branch, localNames }, text, signal) =>
      checkout(path, branch, localNames, text, signal)
    )
  )
}
