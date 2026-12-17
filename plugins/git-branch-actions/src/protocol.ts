// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
export type Branch = {
  /** Full ref name: `refs/heads/main` or `refs/remotes/origin/main`. */
  ref: string
  /** The name git shows: `main` or `origin/main`. */
  name: string
  /** Commits ahead of / behind the branch's upstream, when it has one. */
  ahead: number
  behind: number
  /** Checked out in the workspace the panel is looking at. */
  current: boolean
  /** Set when a worktree has it checked out. */
  worktreePath: string | null
  /** `origin/main`, or null when the branch has no upstream. */
  upstream: string | null
  /** The remote that owns `upstream`, or null. */
  upstreamRemote: string | null
}

export type Remote = { name: string; branches: Branch[] }

export type RepoState = {
  /** `null` when HEAD is detached. */
  current: string | null
  detachedAt: string | null
  /** The paused operation (`merge`, `rebase`, `cherry-pick`, `revert`), or null. */
  operation: string | null
}

export type Failure = { ok: false; code: string; message: string }

export type BranchListing =
  | { ok: true; path: string; state: RepoState; local: Branch[]; remotes: Remote[] }
  | Failure

export type MergePreview = { ok: true; status: 'clean' | 'conflicts' | 'unknown' } | Failure

export type BranchActionResult =
  | { ok: true; outcome: 'done' | 'up-to-date' | 'conflicts'; message: string }
  | Failure

export type BranchAction = 'merge' | 'rebase' | 'checkout' | 'fetch' | 'pull' | 'push'

/** Where a branch with no upstream is published: its upstream's remote, else `origin`, else the only remote. */
export function pushRemote(
  branch: { upstreamRemote: string | null },
  remotes: readonly string[]
): string | null {
  if (branch.upstreamRemote) {
    return branch.upstreamRemote
  }
  if (remotes.includes('origin')) {
    return 'origin'
  }
  return remotes.length === 1 ? (remotes[0] ?? null) : null
}

declare module 'orca' {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- declaration merging needs an interface
  interface PluginRequests {
    'branches.list': { input: { workspaceId: string; locale: string }; output: BranchListing }
    'branch.preview': {
      input: { workspaceId: string; ref: string; locale: string }
      output: MergePreview
    }
    'branch.merge': {
      input: { workspaceId: string; ref: string; locale: string }
      output: BranchActionResult
    }
    'branch.rebase': {
      input: { workspaceId: string; ref: string; locale: string }
      output: BranchActionResult
    }
    'branch.checkout': {
      input: { workspaceId: string; ref: string; locale: string }
      output: BranchActionResult
    }
    'repo.fetch': {
      input: { workspaceId: string; locale: string }
      output: BranchActionResult
    }
    'branch.pull': {
      input: { workspaceId: string; ref: string; locale: string }
      output: BranchActionResult
    }
    'branch.sync': {
      input: { workspaceId: string; ref: string; locale: string }
      output: BranchActionResult
    }
    'branch.push': {
      input: { workspaceId: string; ref: string; locale: string }
      output: BranchActionResult
    }
  }
}
