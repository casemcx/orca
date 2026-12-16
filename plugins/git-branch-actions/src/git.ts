// Worker-only: runs the system `git` in one worktree. The panel never imports this file.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import type { Text } from './copy'
import type { Branch, BranchActionResult, Remote, RepoState } from './protocol'

export class GitError extends Error {}

type GitRun = { code: number; stdout: string; stderr: string }

const execFileAsync = promisify(execFile)

/** No shell: the arguments reach `git` as they are, and a non-zero exit is a result, not a throw. */
export async function git(
  cwd: string,
  args: readonly string[],
  signal?: AbortSignal
): Promise<GitRun> {
  const options = {
    cwd,
    encoding: 'utf8' as const,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
    signal,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  }
  try {
    const { stdout, stderr } = await execFileAsync('git', [...args], options)
    return { code: 0, stdout, stderr }
  } catch (error) {
    const run = error as Error & { code?: string | number; stdout?: string; stderr?: string }
    // A string `code` is a spawn failure (ENOENT, ABORT_ERR); a number is git's exit status.
    if (typeof run.code !== 'number') {
      throw new GitError(run.message)
    }
    return { code: run.code, stdout: run.stdout ?? '', stderr: run.stderr ?? '' }
  }
}

async function gitText(
  cwd: string,
  args: readonly string[],
  signal?: AbortSignal
): Promise<string> {
  const run = await git(cwd, args, signal)
  if (run.code !== 0) {
    throw new GitError(run.stderr.trim() || `git ${args[0]} failed`)
  }
  return run.stdout.trim()
}

export function failed(run: GitRun): BranchActionResult {
  return {
    ok: false,
    code: 'git_failed',
    message: run.stderr.trim() || run.stdout.trim() || 'git failed'
  }
}

/** What a person reads for a ref: `main`, `origin/main`. */
function display(ref: string): string {
  return ref.replace(/^refs\/(?:heads|remotes)\//, '')
}

export async function isWorkTree(cwd: string, signal?: AbortSignal): Promise<boolean> {
  try {
    return (await gitText(cwd, ['rev-parse', '--is-inside-work-tree'], signal)) === 'true'
  } catch {
    return false
  }
}

const REF_FIELDS = [
  '%(refname)',
  '%(refname:short)',
  '%(upstream:track)',
  '%(worktreepath)',
  '%(HEAD)',
  '%(upstream:short)',
  '%(upstream:remotename)'
]

export async function readBranches(
  cwd: string,
  signal?: AbortSignal
): Promise<{ local: Branch[]; remotes: Remote[] }> {
  // Ref names hold no control characters, so NUL separates fields and a newline ends a record.
  const output = await gitText(
    cwd,
    ['for-each-ref', `--format=${REF_FIELDS.join('%00')}`, 'refs/heads', 'refs/remotes'],
    signal
  )
  const local: Branch[] = []
  const remotes = new Map<string, Branch[]>()
  for (const line of output.split('\n')) {
    const [
      ref = '',
      name = '',
      track = '',
      worktreePath = '',
      head = '',
      upstream = '',
      upstreamRemote = ''
    ] = line.split('\0')
    if (!ref) {
      continue
    }
    const branch: Branch = {
      ref,
      name,
      ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
      behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0),
      current: head.trim() === '*',
      worktreePath: worktreePath || null,
      upstream: upstream || null,
      upstreamRemote: upstreamRemote || null
    }
    if (ref.startsWith('refs/heads/')) {
      local.push(branch)
      continue
    }
    const rest = ref.slice('refs/remotes/'.length)
    const slash = rest.indexOf('/')
    // `refs/remotes/<remote>/HEAD` is a symbolic ref, not a branch.
    if (slash < 1 || rest.slice(slash + 1) === 'HEAD') {
      continue
    }
    const remote = rest.slice(0, slash)
    const branches = remotes.get(remote)
    if (branches) {
      branches.push(branch)
    } else {
      remotes.set(remote, [branch])
    }
  }
  return { local, remotes: [...remotes].map(([name, branches]) => ({ name, branches })) }
}

/** Git leaves one of these in the git dir while an operation is paused. */
const OPERATION_MARKERS = {
  MERGE_HEAD: 'merge',
  CHERRY_PICK_HEAD: 'cherry-pick',
  REVERT_HEAD: 'revert',
  'rebase-merge': 'rebase',
  'rebase-apply': 'rebase'
} as const

export async function readState(cwd: string, signal?: AbortSignal): Promise<RepoState> {
  const markers = Object.keys(OPERATION_MARKERS)
  const [head, status, ...paths] = await Promise.all([
    git(cwd, ['symbolic-ref', '--quiet', '--short', 'HEAD'], signal),
    // Untracked files do not block git: it refuses by itself when an operation would overwrite one.
    git(cwd, ['status', '--porcelain', '--untracked-files=no'], signal),
    ...markers.map((marker) => git(cwd, ['rev-parse', '--git-path', marker], signal))
  ])
  if (status.code !== 0) {
    throw new GitError(status.stderr.trim() || 'git status failed')
  }
  let operation: string | null = null
  for (const [index, marker] of markers.entries()) {
    const markerPath = paths[index]?.stdout.trim()
    if (markerPath && existsSync(resolve(cwd, markerPath))) {
      operation = OPERATION_MARKERS[marker as keyof typeof OPERATION_MARKERS]
      break
    }
  }
  const current = head.code === 0 ? head.stdout.trim() : null
  const detachedAt =
    current === null ? await gitText(cwd, ['rev-parse', '--short', 'HEAD'], signal) : null
  return { current, detachedAt, dirty: status.stdout.trim().length > 0, operation }
}

export type Mergeability = 'clean' | 'conflicts' | 'unknown'

/** Whether `source` merges into `current` without touching the worktree (git 2.38 and later). */
export async function previewMerge(
  cwd: string,
  current: string,
  source: string,
  signal?: AbortSignal
): Promise<Mergeability> {
  const run = await git(cwd, ['merge-tree', '--write-tree', current, source], signal)
  if (run.code === 0) {
    return 'clean'
  }
  if (run.code === 1) {
    return 'conflicts'
  }
  return 'unknown'
}

/** `state.current` is the branch checked out here; a paused operation shows in `state.operation`. */
export async function merge(
  cwd: string,
  state: RepoState,
  source: string,
  text: Text,
  signal?: AbortSignal
): Promise<BranchActionResult> {
  const run = await git(cwd, ['merge', '--no-edit', source], signal)
  if (run.code === 0) {
    return run.stdout.startsWith('Already up to date')
      ? {
          ok: true,
          outcome: 'up-to-date',
          message: text.alreadyIn(display(source), state.current ?? '')
        }
      : { ok: true, outcome: 'done', message: text.merged(display(source), state.current ?? '') }
  }
  if ((await readState(cwd, signal)).operation === 'merge') {
    return {
      ok: true,
      outcome: 'conflicts',
      message: text.mergeConflicts(display(source), state.current ?? '')
    }
  }
  return failed(run)
}

export async function rebase(
  cwd: string,
  state: RepoState,
  source: string,
  text: Text,
  signal?: AbortSignal
): Promise<BranchActionResult> {
  const run = await git(cwd, ['rebase', source], signal)
  if (run.code === 0) {
    return run.stdout.includes('is up to date')
      ? {
          ok: true,
          outcome: 'up-to-date',
          message: text.alreadyOn(state.current ?? '', display(source))
        }
      : { ok: true, outcome: 'done', message: text.rebased(state.current ?? '', display(source)) }
  }
  if ((await readState(cwd, signal)).operation === 'rebase') {
    return {
      ok: true,
      outcome: 'conflicts',
      message: text.rebaseConflicts(state.current ?? '', display(source))
    }
  }
  return failed(run)
}

/** A remote branch switches to the local branch of the same name, or gets one tracking it.
 *  `git switch <remote>/<name>` cannot do the second for a name with slashes, so it is spelled out. */
export async function checkout(
  cwd: string,
  branch: Branch,
  localNames: ReadonlySet<string>,
  text: Text,
  signal?: AbortSignal
): Promise<BranchActionResult> {
  const remotePrefix = 'refs/remotes/'
  let target = branch.name
  let args = ['switch', branch.name]
  if (branch.ref.startsWith(remotePrefix)) {
    const rest = branch.ref.slice(remotePrefix.length)
    target = rest.slice(rest.indexOf('/') + 1)
    args = localNames.has(target)
      ? ['switch', target]
      : ['switch', '-c', target, '--track', branch.ref]
  }
  const run = await git(cwd, args, signal)
  return run.code === 0
    ? { ok: true, outcome: 'done', message: text.checkedOut(target) }
    : failed(run)
}
