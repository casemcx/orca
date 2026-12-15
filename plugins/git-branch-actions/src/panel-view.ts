// The panel's DOM: the branch tree, the banners and the branch menu. It draws what it is given;
// src/panel.ts owns the state and the events.
import type { Branch, BranchAction } from './protocol'
import { confirmCopy, describe, type Listing, type Tone } from './panel-copy'

type Props = { class?: string; text?: string; attrs?: Record<string, string> }

/** Every string from git or the host lands as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Node | null)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (props.class !== undefined) {
    node.className = props.class
  }
  if (props.text !== undefined) {
    node.textContent = props.text
  }
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    node.setAttribute(name, value)
  }
  for (const child of children) {
    if (child !== null) {
      node.append(child)
    }
  }
  return node
}

export function banner(tone: Tone | 'plain', text: string): HTMLElement {
  return el('p', { class: tone === 'plain' ? 'banner' : `banner ${tone}`, text })
}

export function branchRow(branch: Branch, selected: boolean): HTMLElement {
  const node = el('div', {
    class: selected ? 'row selected' : 'row',
    attrs: { tabindex: '0', role: 'button', 'aria-haspopup': 'menu', 'data-ref': branch.ref }
  })
  node.append(el('span', { text: branch.name }))
  const note = describe(branch)
  if (note) {
    node.append(el('span', { class: 'note', text: note }))
  }
  return node
}

/** Groups hold no branch themselves: every `.row` under the tree is a branch. */
export function tree(
  listing: Listing,
  selected: string | null,
  collapsed: ReadonlySet<string>
): HTMLElement {
  const node = el('div', { attrs: { role: 'tree' } })
  const groups: { key: string; label: string; branches: Branch[] }[] = []
  if (listing.local.length > 0) {
    groups.push({ key: 'local', label: 'Local', branches: listing.local })
  }
  for (const remote of listing.remotes) {
    if (remote.branches.length > 0) {
      groups.push({ key: `remote:${remote.name}`, label: remote.name, branches: remote.branches })
    }
  }
  for (const group of groups) {
    const details = el('details', { attrs: { 'data-group': group.key } })
    details.open = !collapsed.has(group.key)
    details.append(el('summary', { text: group.label }))
    for (const branch of group.branches) {
      details.append(branchRow(branch, branch.ref === selected))
    }
    node.append(details)
  }
  return node
}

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
export function menu(view: MenuView): HTMLElement {
  const { branch, current, blocked, note, failure, pending, busy } = view
  const node = el('div', { class: 'menu', attrs: { role: 'menu' } })
  if (pending === null) {
    node.append(el('div', { class: 'name', text: branch.name }))
    if (note !== null) {
      node.append(
        el('div', { class: note.tone === 'danger' ? 'info danger' : 'info', text: note.text })
      )
    }
    if (blocked !== null) {
      node.append(el('div', { class: 'info', text: blocked }))
    }
    if (failure !== null) {
      node.append(el('div', { class: 'info danger', text: failure }))
    }
    const disabled = blocked !== null || busy
    node.append(
      item('merge', `Merge into ${current}`, disabled),
      item('rebase', `Rebase ${current} onto this`, disabled),
      item('checkout', 'Checkout', disabled),
      el('hr'),
      item('cancel', 'Cancel', busy)
    )
    return node
  }
  const copy = confirmCopy(pending, branch, current)
  node.append(
    el('div', { class: 'name', text: copy.title }),
    el('div', { class: 'info', text: copy.detail })
  )
  if (failure !== null) {
    node.append(el('div', { class: 'info danger', text: failure }))
  }
  node.append(
    el(
      'div',
      { class: 'actions' },
      button(
        'confirm',
        busy ? 'Running…' : 'Confirm',
        pending === 'rebase' ? 'danger' : 'primary',
        busy
      ),
      button('back', 'Back', '', busy)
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
