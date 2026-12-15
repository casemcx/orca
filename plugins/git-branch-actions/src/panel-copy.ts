// What the panel says: why an action is blocked, what a merge preview found, and the confirm questions.
import type { Text } from './copy'
import type { Branch, BranchAction, BranchListing, MergePreview, RepoState } from './protocol'

export type Listing = Extract<BranchListing, { ok: true }>
export type Tone = 'success' | 'warning' | 'danger'

export function findBranch(listing: Listing, ref: string): Branch | null {
  const branches = [...listing.local, ...listing.remotes.flatMap((remote) => remote.branches)]
  return branches.find((branch) => branch.ref === ref) ?? null
}

/** Why the worker would refuse an action on this branch, or null when it would run. */
export function blockedReason(repo: RepoState, branch: Branch, text: Text): string | null {
  if (branch.current) {
    return text.sameBranch(branch.name)
  }
  if (repo.current === null) {
    return text.detached(repo.detachedAt ?? '')
  }
  if (repo.operation !== null) {
    return text.operationPaused(text.operation(repo.operation))
  }
  return null
}

export function previewNote(
  answer: MergePreview | null,
  text: Text
): { tone: Tone; text: string } | null {
  if (answer === null) {
    return null
  }
  if (!answer.ok) {
    return { tone: 'danger', text: answer.message }
  }
  if (answer.status === 'clean') {
    return { tone: 'success', text: text.previewClean }
  }
  if (answer.status === 'conflicts') {
    return { tone: 'warning', text: text.previewConflicts }
  }
  return { tone: 'warning', text: text.previewUnknown }
}

export function confirmCopy(
  action: BranchAction,
  branch: Branch,
  current: string,
  text: Text
): { title: string; detail: string } {
  if (action === 'merge') {
    return { title: text.mergeTitle(branch.name, current), detail: text.mergeDetail }
  }
  if (action === 'rebase') {
    return {
      title: text.rebaseTitle(current, branch.name),
      detail: text.rebaseDetail(current, branch.name)
    }
  }
  return {
    title: text.checkoutTitle(branch.name),
    detail: branch.ref.startsWith('refs/remotes/')
      ? text.checkoutRemoteDetail
      : text.checkoutLocalDetail
  }
}
