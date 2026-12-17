// The panel's mutable state and the menu helpers that only touch it.
import { strings } from './copy'
import type { PendingAction, Tone } from './panel-copy'
import type { Branch, BranchListing, MergePreview } from './protocol'

/** Orca's UI language; the worker has none of its own, so every request carries it. */
export const text = strings(orca.locale)

export const state = {
  /** The focused workspace's id, from `workspace.readContext`. */
  workspaceId: null as string | null,
  listing: null as BranchListing | null,
  loading: true,
  busy: false,
  /** The branch whose menu is open, by full ref name. */
  selected: null as string | null,
  /** Where the menu opens: at the pointer, or at the row when null. */
  at: null as { x: number; y: number } | null,
  /** Open the menu with its first item focused, as a keyboard does. */
  byKeyboard: false,
  preview: null as MergePreview | null,
  /** The action waiting for Confirm. */
  pending: null as PendingAction | null,
  /** A refused or failed action's message, shown in the open menu. */
  failure: null as string | null,
  notice: null as { tone: Tone; text: string } | null,
  collapsed: new Set<string>(),
  menuNode: null as HTMLElement | null
}

export function closeMenu(): void {
  state.selected = null
  state.at = null
  state.preview = null
  state.pending = null
  state.failure = null
}

/** Takes the menu off the page without redrawing the tree, so a click that started outside it
 *  still reaches the control under the pointer. */
export function hideMenu(): void {
  closeMenu()
  state.menuNode?.remove()
  state.menuNode = null
  document.querySelector('.row.selected')?.classList.remove('selected')
}

export function currentBranch(): Branch | null {
  if (state.listing?.ok !== true) {
    return null
  }
  return state.listing.local.find((branch) => branch.current) ?? null
}
