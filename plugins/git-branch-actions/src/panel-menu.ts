// The branch menu: its action list, its confirm step and where it opens. It draws what it is
// given; src/panel.ts owns the state and the events.
import type { Text } from './copy'
import { confirmCopy, type Tone } from './panel-copy'
import { icon, TONE_ICON } from './panel-icons'
import { el } from './panel-view'
import type { Branch, BranchAction } from './protocol'

function item(action: string, text: string, disabled: boolean): HTMLButtonElement {
  const node = el('button', {
    class: 'item',
    text,
    attrs: { type: 'button', 'data-action': action, role: 'menuitem' }
  })
  node.disabled = disabled
  return node
}

function button(
  action: string,
  text: string,
  variant: string,
  disabled: boolean
): HTMLButtonElement {
  const node = el('button', {
    class: variant ? `btn ${variant}` : 'btn',
    text,
    attrs: { type: 'button', 'data-action': action }
  })
  node.disabled = disabled
  return node
}

function line(text: string, tone: Tone | 'plain' = 'plain'): HTMLElement {
  return el(
    'div',
    { class: tone === 'plain' ? 'm-note' : `m-note ${tone}` },
    icon(TONE_ICON[tone], 'sm'),
    el('span', { text })
  )
}

export type MenuView = {
  branch: Branch
  current: string
  /** Why every action is disabled, or null. */
  blocked: string | null
  note: { tone: Tone; text: string } | null
  /** A refused or failed action's message. */
  failure: string | null
  /** The action waiting for Confirm, or null for the action list. */
  pending: BranchAction | null
  busy: boolean
}

/** Every control carries `data-action`; src/panel.ts reads it from the click. */
export function menu(view: MenuView, text: Text): HTMLElement {
  const { branch, current, blocked, note, failure, pending, busy } = view
  const node = el('div', { class: 'menu', attrs: { role: 'menu' } })
  if (pending === null) {
    node.append(
      el(
        'div',
        { class: 'm-head' },
        el('span', { class: 'm-name', text: branch.name }),
        note === null ? null : line(note.text, note.tone),
        blocked === null ? null : line(blocked),
        failure === null ? null : el('div', { class: 'm-note danger', text: failure })
      )
    )
    const disabled = blocked !== null || busy
    node.append(
      item('merge', text.mergeInto(current), disabled),
      item('rebase', text.rebaseOnto(current), disabled),
      item('checkout', text.checkout, disabled)
    )
    return node
  }
  const copy = confirmCopy(pending, branch, current, text)
  node.append(
    el(
      'div',
      { class: 'm-head' },
      el('span', { class: 'm-title', text: copy.title }),
      el('div', { class: 'm-note', text: copy.detail }),
      failure === null ? null : el('div', { class: 'm-note danger', text: failure })
    ),
    el(
      'div',
      { class: 'actions' },
      button(
        'confirm',
        busy ? text.running : text.confirm,
        pending === 'rebase' ? 'danger' : 'primary',
        busy
      ),
      button('back', text.back, 'ghost', busy)
    )
  )
  return node
}

/** Puts the menu at the pointer, or under its row, kept inside the window. */
export function placeMenu(
  node: HTMLElement,
  at: { x: number; y: number } | null,
  ref: string
): void {
  let x = at?.x ?? 0
  let y = at?.y ?? 0
  if (at === null) {
    const row = Array.from(document.querySelectorAll<HTMLElement>('.row')).find(
      (candidate) => candidate.dataset.ref === ref
    )
    const rect = row?.getBoundingClientRect()
    x = rect?.left ?? 0
    y = rect?.bottom ?? 0
  }
  const size = node.getBoundingClientRect()
  node.style.left = `${Math.max(4, Math.min(x, window.innerWidth - size.width - 4))}px`
  node.style.top = `${Math.max(4, Math.min(y, window.innerHeight - size.height - 4))}px`
}
