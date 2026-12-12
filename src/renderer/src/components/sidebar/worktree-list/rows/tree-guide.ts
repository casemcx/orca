import type { RenderRow } from '../listing/render-row'

/** Elbow from the tree rail to the card. Matches the extra left margin on a tree child. */
export const TREE_GUIDE_ELBOW_PX = 9
/** Vertical center of a single-line card (py-1.5 + 18px line + 2px border = 32px). */
export const TREE_GUIDE_ROW_CENTER_PX = 16
/**
 * Tree children trade this much inner padding for the elbow margin, so the title stays put
 * while the selected fill starts at the elbow.
 */
export const TREE_GUIDE_CONTENT_INDENT_PULL = 7

function isWorktreeTreeRow(row: RenderRow): boolean {
  return row.type === 'item' && row.depth === 0
}

export function isLastRepoTreeChild(rows: readonly RenderRow[], index: number): boolean {
  for (let cursor = index + 1; cursor < rows.length; cursor++) {
    const next = rows[cursor]
    if (next.type === 'header' || next.type === 'host-header') {
      return true
    }
    if (isWorktreeTreeRow(next)) {
      return false
    }
  }
  return true
}

export function headerHasWorktreeTreeChild(
  rows: readonly RenderRow[],
  headerIndex: number
): boolean {
  for (let cursor = headerIndex + 1; cursor < rows.length; cursor++) {
    const next = rows[cursor]
    if (next.type === 'header' || next.type === 'host-header') {
      return false
    }
    if (isWorktreeTreeRow(next)) {
      return true
    }
  }
  return false
}
