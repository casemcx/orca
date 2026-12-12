import type { RenderRow } from '../listing/render-row'

/** Elbow from the folder-icon column to the card. Matches the extra left margin on a tree child. */
export const TREE_GUIDE_ELBOW_PX = 12
/** Vertical center of a single-line card, where the status dot sits. */
export const TREE_GUIDE_ROW_CENTER_PX = 18
/**
 * Tree children trade this much inner padding for the elbow margin, so the title stays put
 * while the selected fill starts at the elbow.
 */
export const TREE_GUIDE_CONTENT_INDENT_PULL = 7

function isWorktreeTreeRow(row: RenderRow): boolean {
  return row.type === 'item' || (row.type === 'lineage-group' && row.folder === undefined)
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
