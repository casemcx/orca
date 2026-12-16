// Worker-only: fetch, pull and push in one worktree.
import type { Text } from './copy'
import { failed, git, readState } from './git'
import type { Branch, BranchActionResult } from './protocol'

/** Updates remote-tracking refs only. A repository with no remote has nothing to fetch. */
export async function fetchRemotes(
  cwd: string,
  text: Text,
  signal?: AbortSignal
): Promise<BranchActionResult> {
  const listed = await git(cwd, ['remote'], signal)
  if (listed.code !== 0) {
    return failed(listed)
  }
  if (listed.stdout.trim() === '') {
    return { ok: false, code: 'no_remote', message: text.noRemote }
  }
  const run = await git(cwd, ['fetch', '--all', '--prune'], signal)
  return run.code === 0 ? { ok: true, outcome: 'done', message: text.fetched } : failed(run)
}

/** Pulls the branch checked out in `cwd`. A conflict is left for Source Control, like merge. */
export async function pull(
  cwd: string,
  branch: Branch,
  text: Text,
  signal?: AbortSignal
): Promise<BranchActionResult> {
  const run = await git(cwd, ['pull', '--no-edit'], signal)
  if (run.code === 0) {
    return /already up to date/i.test(`${run.stdout}\n${run.stderr}`)
      ? { ok: true, outcome: 'up-to-date', message: text.alreadyUpdated(branch.name) }
      : { ok: true, outcome: 'done', message: text.pulled(branch.name) }
  }
  const operation = (await readState(cwd, signal)).operation
  if (operation === 'merge' || operation === 'rebase') {
    return { ok: true, outcome: 'conflicts', message: text.pullConflicts(branch.name) }
  }
  return failed(run)
}

/** Pushes `branch` to `remote`. With no upstream, also sets `remote/<name>` as the upstream. */
export async function push(
  cwd: string,
  branch: Branch,
  remote: string,
  text: Text,
  signal?: AbortSignal
): Promise<BranchActionResult> {
  const remoteBranch =
    branch.upstream !== null && branch.upstreamRemote !== null
      ? branch.upstream.slice(branch.upstreamRemote.length + 1)
      : branch.name
  const run = await git(
    cwd,
    branch.upstream === null
      ? ['push', '-u', remote, branch.name]
      : ['push', remote, `${branch.name}:${remoteBranch}`],
    signal
  )
  if (run.code !== 0) {
    return failed(run)
  }
  if (/everything up-to-date/i.test(`${run.stdout}\n${run.stderr}`)) {
    return { ok: true, outcome: 'up-to-date', message: text.alreadyPushed(branch.name) }
  }
  const target = `${remote}/${remoteBranch}`
  return {
    ok: true,
    outcome: 'done',
    message:
      branch.upstream === null
        ? text.pushedWithUpstream(branch.name, target)
        : text.pushed(branch.name, target)
  }
}
