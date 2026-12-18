// What the panel says: why an action is blocked, what a merge preview found, and the confirm questions.
import type { Text } from './copy'
import {
  pushRemote,
  type Branch,
  type BranchAction,
  type BranchListing,
  type MergePreview,
  type RepoState
} from './protocol'

/** Actions the panel can confirm, including Sync which the worker runs as one request. */
export type PendingAction = BranchAction | 'sync'

export type PrimarySync = {
  action: 'fetch' | 'pull-current' | 'push-current' | 'sync-current'
  label: string
  title: string
  /** Why this action cannot run, apart from the panel being busy. */
  disabled: boolean
  /** In sync: a quiet fetch, not a primary action. */
  quiet: boolean
}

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

/** Why Update is refused on this branch, or null when pull would run. */
export function pullBlocked(repo: RepoState, branch: Branch, text: Text): string | null {
  if (repo.current === null) {
    return text.detached(repo.detachedAt ?? '')
  }
  if (repo.operation !== null) {
    return text.operationPaused(text.operation(repo.operation))
  }
  if (branch.upstream === null) {
    return text.noUpstream
  }
  return null
}

/** Why Push is refused on this branch, or null when push would run. */
export function pushBlocked(
  repo: RepoState,
  branch: Branch,
  remotes: readonly string[],
  text: Text
): string | null {
  if (repo.operation !== null) {
    return text.operationPaused(text.operation(repo.operation))
  }
  if (pushRemote(branch, remotes) !== null) {
    return null
  }
  return remotes.length === 0 ? text.noRemote : text.pushNeedsRemote
}

/** The one button above Local: fetch when already in sync, else pull, push, or pull-then-push. */
export function primarySync(
  repo: RepoState,
  branch: Branch | null,
  remotes: readonly string[],
  text: Text
): PrimarySync {
  const ahead = branch?.ahead ?? 0
  const behind = branch?.behind ?? 0
  if (branch !== null && ahead > 0 && behind > 0) {
    const reason = pullBlocked(repo, branch, text) ?? pushBlocked(repo, branch, remotes, text)
    const label = text.syncCounts(behind, ahead)
    return {
      action: 'sync-current',
      label,
      title: reason ?? label,
      disabled: reason !== null,
      quiet: false
    }
  }
  if (branch !== null && behind > 0) {
    const reason = pullBlocked(repo, branch, text)
    const label = text.updateCommits(behind)
    return {
      action: 'pull-current',
      label,
      title: reason ?? label,
      disabled: reason !== null,
      quiet: false
    }
  }
  if (branch !== null && ahead > 0) {
    const reason = pushBlocked(repo, branch, remotes, text)
    const label = text.pushCommits(ahead)
    return {
      action: 'push-current',
      label,
      title: reason ?? label,
      disabled: reason !== null,
      quiet: false
    }
  }
  const reason = remotes.length === 0 ? text.noRemote : null
  return {
    action: 'fetch',
    label: text.checkUpdates,
    title: reason ?? text.checkUpdates,
    disabled: reason !== null,
    quiet: true
  }
}

/** Notes for the current branch's menu: one line per distinct reason an item is off. */
export function syncNotes(
  repo: RepoState,
  branch: Branch,
  remotes: readonly string[],
  text: Text
): string[] {
  if (repo.operation !== null) {
    return [text.operationPaused(text.operation(repo.operation))]
  }
  const notes: string[] = []
  if (branch.upstream === null) {
    notes.push(remotes.length === 0 ? text.noRemote : text.noUpstream)
  }
  if (branch.upstream === null && remotes.length > 1 && !remotes.includes('origin')) {
    notes.push(text.pushNeedsRemote)
  }
  return notes
}

export function confirmCopy(
  action: PendingAction,
  branch: Branch,
  current: string,
  text: Text,
  remotes: readonly string[] = []
): { title: string; detail: string } {
  if (action === 'sync') {
    return { title: text.syncTitle(branch.name), detail: text.syncDetail }
  }
  if (action === 'pull') {
    return { title: text.pullTitle(branch.name), detail: text.pullDetail }
  }
  if (action === 'push') {
    const remote = pushRemote(branch, remotes)
    const target = branch.upstream ?? (remote === null ? branch.name : `${remote}/${branch.name}`)
    return {
      title: text.pushTitle(branch.name),
      detail:
        branch.upstream === null ? text.pushSetUpstreamDetail(target) : text.pushDetail(target)
    }
  }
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
