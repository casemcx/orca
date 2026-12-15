// The plugin's own worker: it turns the panel's workspace id into a local path and runs git
// there (src/git.ts). Orca transpiles this file when it loads, so there is no build step.
import type { OrcaWorkerApi, PanelRequestContext } from 'orca/worker'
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
  signal: AbortSignal
): Promise<Resolved> {
  const { workspaces, truncated } = await orca.host.call('workspace.list', {}, { signal })
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId)
  if (!workspace) {
    return failure(
      'workspace_not_found',
      truncated
        ? 'Orca lists more workspaces than it returns; this one is not among them.'
        : `Orca does not list a workspace with id ${workspaceId}.`
    )
  }
  if (
    (workspace.hostId !== null && workspace.hostId !== 'local') ||
    WSL_PATH.test(workspace.path)
  ) {
    return failure(
      'unsupported_host',
      'This workspace is not on this computer; the plugin only runs git in local workspaces.'
    )
  }
  if (!(await isWorkTree(workspace.path, signal))) {
    return failure('not_a_repository', `${workspace.path} is not a Git work tree.`)
  }
  return { ok: true, path: workspace.path }
}

/** Why an action is refused, or null when the worker may run it. */
function refusal(state: RepoState, branch: Branch): Failure | null {
  if (branch.current) {
    return failure('same_branch', `${branch.name} is the branch checked out here.`)
  }
  if (state.current === null) {
    return failure(
      'detached_head',
      `HEAD is detached at ${state.detachedAt}; check out a branch first.`
    )
  }
  if (state.operation !== null) {
    return failure(
      'operation_in_progress',
      `A ${state.operation} is paused here; finish or abort it in Source Control first.`
    )
  }
  return null
}

/** Only a ref git itself just listed is ever passed to git. */
async function prepare(
  orca: OrcaWorkerApi,
  workspaceId: string,
  ref: string,
  signal: AbortSignal
): Promise<Prepared> {
  const resolved = await resolveWorkspace(orca, workspaceId, signal)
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
    return failure('unknown_branch', `This repository has no branch ${ref} any more.`)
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
    async ({ workspaceId }, { signal }): Promise<BranchListing> => {
      try {
        const resolved = await resolveWorkspace(orca, workspaceId, signal)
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
    async ({ workspaceId, ref }, { signal }): Promise<MergePreview> => {
      try {
        const prepared = await prepare(orca, workspaceId, ref, signal)
        if (!prepared.ok) {
          return prepared
        }
        if (prepared.state.current === null) {
          return failure(
            'detached_head',
            `HEAD is detached at ${prepared.state.detachedAt}; check out a branch first.`
          )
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
        signal: AbortSignal
      ) => Promise<BranchActionResult>
    ) =>
    async (
      { workspaceId, ref }: { workspaceId: string; ref: string },
      { signal }: PanelRequestContext
    ): Promise<BranchActionResult> => {
      try {
        const prepared = await prepare(orca, workspaceId, ref, signal)
        if (!prepared.ok) {
          return prepared
        }
        return (
          refusal(prepared.state, prepared.branch) ?? (await run(prepared.path, prepared, signal))
        )
      } catch (error) {
        return failure('failed', messageOf(error))
      }
    }

  orca.panels.handle(
    'branch.merge',
    action((path, { state, branch }, signal) => merge(path, state, branch.ref, signal))
  )
  orca.panels.handle(
    'branch.rebase',
    action((path, { state, branch }, signal) => rebase(path, state, branch.ref, signal))
  )
  orca.panels.handle(
    'branch.checkout',
    action((path, { branch, localNames }, signal) => checkout(path, branch, localNames, signal))
  )
}
