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
}

export type Remote = { name: string; branches: Branch[] }

export type RepoState = {
  /** `null` when HEAD is detached. */
  current: string | null
  detachedAt: string | null
  dirty: boolean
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

export type BranchAction = 'merge' | 'rebase' | 'checkout'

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
  }
}
