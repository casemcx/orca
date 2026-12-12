import type React from 'react'
import {
  getProjectGroupHeaderPaddingLeft,
  WORKTREE_SECTION_HEADER_PADDING_LEFT
} from './indentation'

/** Half of the 16px header icon, so the stem hangs from the icon's center column. */
const HEADER_ICON_CENTER_OFFSET = 8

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
      : WORKTREE_SECTION_HEADER_PADDING_LEFT) + HEADER_ICON_CENTER_OFFSET
  return <span data-worktree-tree-stem="" aria-hidden style={{ left }} />
}
