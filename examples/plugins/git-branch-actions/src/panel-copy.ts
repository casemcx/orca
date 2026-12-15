// What the panel says: the branch notes, why an action is blocked, and the confirm questions.
import type { Branch, BranchAction, BranchListing, MergePreview, RepoState } from './protocol'

export type Listing = Extract<BranchListing, { ok: true }>
export type Tone = 'success' | 'warning' | 'danger'

export function findBranch(listing: Listing, ref: string): Branch | null {
  const branches = [...listing.local, ...listing.remotes.flatMap((remote) => remote.branches)]
  return branches.find((branch) => branch.ref === ref) ?? null
}

/** The text beside a branch name: `current`, `2 ahead · 1 behind`, `in another worktree`. */
export function describe(branch: Branch): string {
  const notes: string[] = []
  if (branch.current) {
    notes.push('current')
  }
  if (branch.ahead > 0) {
    notes.push(`${branch.ahead} ahead`)
  }
  if (branch.behind > 0) {
    notes.push(`${branch.behind} behind`)
  }
  if (branch.worktreePath !== null && !branch.current) {
    notes.push('in another worktree')
  }
  return notes.join(' · ')
}

/** Why the worker would refuse an action on this branch, or null when it would run. */
export function blockedReason(repo: RepoState, branch: Branch): string | null {
  if (branch.current) {
    return `${branch.name} is the branch checked out here.`
  }
  if (repo.current === null) {
    return `HEAD is detached at ${repo.detachedAt}; check out a branch first.`
  }
  if (repo.operation !== null) {
    return `A ${repo.operation} is paused here; finish or abort it in Source Control first.`
  }
  return null
}

export function previewNote(answer: MergePreview | null): { tone: Tone; text: string } | null {
  if (answer === null) {
    return null
  }
  if (!answer.ok) {
    return { tone: 'danger', text: answer.message }
  }
  if (answer.status === 'clean') {
    return { tone: 'success', text: 'Merges into the current branch cleanly.' }
  }
  if (answer.status === 'conflicts') {
    return {
      tone: 'warning',
      text: 'Conflicts with the current branch: the merge stops for you to resolve in Source Control.'
    }
  }
  return {
    tone: 'warning',
    text: 'Could not tell whether it merges cleanly (this git has no merge-tree --write-tree).'
  }
}

export function confirmCopy(
  action: BranchAction,
  branch: Branch,
  current: string
): { title: string; detail: string } {
  if (action === 'merge') {
    return {
      title: `Merge ${branch.name} into ${current}?`,
      detail: 'Fast-forwards when it can, otherwise adds a merge commit.'
    }
  }
  if (action === 'rebase') {
    return {
      title: `Rebase ${current} onto ${branch.name}?`,
      detail: `Rewrites the commits of ${current} that ${branch.name} does not have.`
    }
  }
  return {
    title: `Check out ${branch.name}?`,
    detail: branch.ref.startsWith('refs/remotes/')
      ? 'Switches to the local branch of the same name, or creates one tracking it.'
      : 'Switches this workspace to that branch.'
  }
}
