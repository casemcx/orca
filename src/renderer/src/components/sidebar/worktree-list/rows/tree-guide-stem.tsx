import type React from 'react'
import {
  getProjectGroupHeaderPaddingLeft,
  WORKTREE_SECTION_HEADER_PADDING_LEFT
} from './indentation'

/** Offset from header left padding so the stem aligns with GROUPED_WORKTREE_CHILD_INDENT (10 + 3 = 13px). */
const HEADER_STEM_OFFSET = 3

export function WorktreeTreeStem({
  isProjectHeader,
  projectGroupDepth
}: {
  isProjectHeader: boolean
  projectGroupDepth: number | undefined
}): React.JSX.Element {
  const left =
    (isProjectHeader
      ? getProjectGroupHeaderPaddingLeft(projectGroupDepth ?? 0)
      : WORKTREE_SECTION_HEADER_PADDING_LEFT) + HEADER_STEM_OFFSET
  return <span data-worktree-tree-stem="" aria-hidden style={{ left }} />
}
