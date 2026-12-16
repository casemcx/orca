// The panel's DOM: the header, the notices and the branch tree. It draws what it is given;
// src/panel.ts owns the state and the events.
import type { Text } from './copy'
import type { Listing, Tone } from './panel-copy'
import { icon, TONE_ICON, type IconName } from './panel-icons'
import type { Branch } from './protocol'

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

function tool(action: string, label: string, disabled: boolean, title: string): HTMLButtonElement {
  const node = el('button', {
    class: 'btn',
    text: label,
    attrs: { type: 'button', 'data-action': action, title }
  })
  node.disabled = disabled
  return node
}

/** The panel title, sync actions for the current branch, and refresh. Refresh spins while a read is in flight. */
export function head(
  actions: {
    disabled: boolean
    loading: boolean
    fetchDisabled: boolean
    pullDisabled: boolean
    pushDisabled: boolean
    fetchTitle: string
    pullTitle: string
    pushTitle: string
  },
  text: Text
): HTMLElement {
  const button = el(
    'button',
    {
      class: 'icon-btn',
      attrs: {
        type: 'button',
        'data-action': 'refresh',
        'aria-label': text.refresh,
        title: text.refresh
      }
    },
    icon('refresh', actions.loading ? 'sm spin' : 'sm')
  )
  button.disabled = actions.disabled
  return el(
    'div',
    { class: 'head' },
    el('h1', { class: 'title', text: text.title }),
    el(
      'div',
      { class: 'tools' },
      tool('fetch', text.fetch, actions.disabled || actions.fetchDisabled, actions.fetchTitle),
      tool('pull-current', text.pull, actions.disabled || actions.pullDisabled, actions.pullTitle),
      tool('push-current', text.push, actions.disabled || actions.pushDisabled, actions.pushTitle),
      button
    )
  )
}

/** One row shape for a paused operation, uncommitted changes, an action's result and a failure.
 *  A result carries a quiet dismiss control; a failure, a Retry. */
export function notice(
  tone: Tone | 'plain',
  body: string,
  text: Text,
  action?: 'retry' | 'dismiss'
): HTMLElement {
  const node = el(
    'div',
    { class: tone === 'plain' ? 'notice' : `notice ${tone}`, attrs: { role: 'status' } },
    icon(TONE_ICON[tone]),
    el('p', { text: body })
  )
  if (action === 'retry') {
    node.append(
      el('button', {
        class: 'btn',
        text: text.retry,
        attrs: { type: 'button', 'data-action': 'refresh' }
      })
    )
  } else if (action === 'dismiss') {
    node.append(
      el(
        'button',
        {
          class: 'icon-btn sm',
          attrs: {
            type: 'button',
            'data-action': 'dismiss',
            'aria-label': text.dismiss,
            title: text.dismiss
          }
        },
        icon('x', 'sm')
      )
    )
  }
  return node
}

/** What the panel says when it has no list to show. */
export function empty(title: string | null, text: string, name: IconName): HTMLElement {
  return el(
    'div',
    { class: 'empty' },
    icon(name, name === 'refresh' ? 'spin' : ''),
    el('p', {}, title === null ? null : el('b', { text: title }), document.createTextNode(text))
  )
}

function count(direction: 'up' | 'down', value: number, words: string): HTMLElement {
  return el(
    'span',
    { class: `n ${direction}` },
    icon(direction),
    el('span', { attrs: { 'aria-hidden': 'true' }, text: String(value) }),
    el('span', { class: 'sr', text: words })
  )
}

/** `label` drops the remote prefix a group heading already shows. */
export function branchRow(
  branch: Branch,
  selected: boolean,
  text: Text,
  label = branch.name
): HTMLElement {
  const node = el('div', {
    class: selected ? 'row selected' : 'row',
    attrs: {
      tabindex: '0',
      role: 'button',
      'aria-haspopup': 'menu',
      'data-ref': branch.ref,
      ...(branch.current ? { 'data-current': 'true' } : {})
    }
  })
  node.append(el('span', { class: 'name', text: label }))
  if (branch.ahead > 0 || branch.behind > 0) {
    const parts = [
      branch.ahead > 0 ? text.ahead(branch.ahead) : null,
      branch.behind > 0 ? text.behind(branch.behind) : null
    ]
    const meta = el('span', { class: 'meta', attrs: { title: parts.join(text.separator) } })
    if (branch.ahead > 0) {
      meta.append(count('up', branch.ahead, text.ahead(branch.ahead)))
    }
    if (branch.behind > 0) {
      meta.append(count('down', branch.behind, text.behind(branch.behind)))
    }
    node.append(meta)
  }
  if (branch.worktreePath !== null && !branch.current) {
    node.append(
      el(
        'span',
        { class: 'meta', attrs: { title: text.otherWorktree } },
        icon('laptop', 'sm'),
        el('span', { class: 'sr', text: text.otherWorktree })
      )
    )
  }
  if (branch.current) {
    node.append(icon('check'), el('span', { class: 'sr', text: text.current }))
  } else {
    node.append(icon('more', 'more'))
  }
  return node
}

/** Groups hold no branch themselves: every `.row` under the tree is a branch. */
export function tree(
  listing: Listing,
  selected: string | null,
  collapsed: ReadonlySet<string>,
  text: Text
): HTMLElement {
  const node = el('div', { attrs: { role: 'tree' } })
  const groups: { key: string; label: string; branches: Branch[]; remote: number }[] = []
  if (listing.local.length > 0) {
    groups.push({ key: 'local', label: text.local, branches: listing.local, remote: 0 })
  }
  listing.remotes.forEach((remote, index) => {
    if (remote.branches.length > 0) {
      groups.push({
        key: `remote:${remote.name}`,
        label: remote.name,
        branches: remote.branches,
        remote: (index % 4) + 1
      })
    }
  })
  for (const group of groups) {
    const details = el('details', {
      attrs: {
        'data-group': group.key,
        ...(group.remote > 0 ? { 'data-remote': String(group.remote) } : {})
      }
    })
    details.open = !collapsed.has(group.key)
    details.append(
      el(
        'summary',
        {},
        icon('chevron', 'sm'),
        el('span', { text: group.label }),
        el('span', { class: 'count', text: String(group.branches.length) })
      )
    )
    const prefix = group.remote > 0 ? `${group.label}/` : ''
    for (const branch of group.branches) {
      details.append(
        branchRow(branch, branch.ref === selected, text, branch.name.slice(prefix.length))
      )
    }
    node.append(details)
  }
  return node
}
