// An HTML panel: Orca serves a page that loads this file as a module and injects `window.orca`
// before it runs. It only draws and asks; every git call goes through the worker
// (`orca.plugin.request`), typed by src/protocol.ts.
import { strings } from './copy'
import type { BranchAction, BranchListing, MergePreview } from './protocol'
import { blockedReason, findBranch, previewNote, type Tone } from './panel-copy'
import { menu, placeMenu } from './panel-menu'
import { PANEL_STYLE } from './panel-style'
import { el, empty, head, notice, tree } from './panel-view'

/** Orca's UI language; the worker has none of its own, so every request carries it. */
const text = strings(orca.locale)

const REQUEST = {
  merge: 'branch.merge',
  rebase: 'branch.rebase',
  checkout: 'branch.checkout'
} as const

const state = {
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
  pending: null as BranchAction | null,
  /** A refused or failed action's message, shown in the open menu. */
  failure: null as string | null,
  notice: null as { tone: Tone; text: string } | null,
  collapsed: new Set<string>()
}

/** False until the first read settles, so the context every subscriber gets first is not read twice. */
let ready = false
let menuNode: HTMLElement | null = null

function closeMenu(): void {
  state.selected = null
  state.at = null
  state.preview = null
  state.pending = null
  state.failure = null
}

/** Takes the menu off the page without redrawing the tree, so a click that started outside it
 *  still reaches the control under the pointer. */
function hideMenu(): void {
  closeMenu()
  menuNode?.remove()
  menuNode = null
  document.querySelector('.row.selected')?.classList.remove('selected')
}

async function load(): Promise<void> {
  state.loading = true
  render()
  try {
    const context = await orca.host.call('workspace.readContext')
    const id = context?.workspaceId ?? null
    state.workspaceId = id
    if (id === null) {
      state.listing = null
      return
    }
    const answer = await orca.plugin.request('branches.list', {
      workspaceId: id,
      locale: orca.locale
    })
    state.listing = answer
    if (answer.ok && state.selected !== null && findBranch(answer, state.selected) === null) {
      closeMenu()
    }
  } catch (error) {
    state.listing = {
      ok: false,
      code: 'request_failed',
      message: error instanceof Error ? error.message : String(error)
    }
  } finally {
    ready = true
    state.loading = false
    render()
  }
}

function openMenu(ref: string, at: { x: number; y: number } | null, byKeyboard: boolean): void {
  if (state.busy) {
    return
  }
  state.selected = ref
  state.at = at
  state.byKeyboard = byKeyboard
  state.preview = null
  state.pending = null
  state.failure = null
  state.notice = null
  render()
  const id = state.workspaceId
  if (id === null) {
    return
  }
  void orca.plugin
    .request('branch.preview', { workspaceId: id, ref, locale: orca.locale }, { timeoutMs: 60000 })
    .then((answer) => {
      if (state.selected === ref) {
        state.preview = answer
        render()
      }
    })
    .catch(() => undefined)
}

async function run(action: BranchAction, ref: string): Promise<void> {
  const id = state.workspaceId
  if (id === null || state.busy) {
    return
  }
  state.busy = true
  state.failure = null
  render()
  try {
    const answer = await orca.plugin.request(
      REQUEST[action],
      { workspaceId: id, ref, locale: orca.locale },
      { timeoutMs: 120000 }
    )
    if (answer.ok) {
      state.notice = {
        tone: answer.outcome === 'conflicts' ? 'warning' : 'success',
        text: answer.message
      }
      closeMenu()
    } else {
      state.failure = answer.message
    }
  } catch (error) {
    state.failure = error instanceof Error ? error.message : String(error)
  } finally {
    state.busy = false
    state.pending = null
    render()
    await load()
  }
}

/** What a control in the tree or the menu asks for, by its `data-action`. */
function act(action: string | undefined): void {
  if (action === 'refresh') {
    void load()
    return
  }
  if (action === 'dismiss') {
    state.notice = null
    render()
    // The dismissed control is gone; the refresh beside the title takes the focus.
    document.querySelector<HTMLElement>('.head .icon-btn')?.focus()
    return
  }
  const ref = state.selected
  if (!ref) {
    return
  }
  if (action === 'back') {
    state.pending = null
    state.failure = null
    render()
  } else if (action === 'confirm') {
    if (state.pending !== null) {
      void run(state.pending, ref)
    }
  } else if (action === 'merge' || action === 'rebase' || action === 'checkout') {
    state.pending = action
    state.failure = null
    render()
  }
}

function render(): void {
  const root = document.getElementById('root')
  if (root === null) {
    return
  }
  const { listing } = state
  const nodes: Node[] = [
    head(
      {
        disabled: state.loading || state.busy || state.workspaceId === null,
        loading: state.loading
      },
      text
    )
  ]
  if (state.notice !== null) {
    nodes.push(notice(state.notice.tone, state.notice.text, text, 'dismiss'))
  }
  // A refresh keeps the list it has; only the first read has nothing to show.
  if (listing === null && state.loading) {
    nodes.push(empty(null, text.reading, 'refresh'))
  }
  if (state.workspaceId === null && !state.loading) {
    nodes.push(empty(text.noWorkspace, text.noWorkspaceHint, 'branch'))
  }
  if (listing !== null && !listing.ok) {
    nodes.push(notice('danger', `${listing.code}: ${listing.message}`, text, 'retry'))
  }
  const open =
    listing?.ok === true && state.selected !== null ? findBranch(listing, state.selected) : null
  if (listing?.ok === true) {
    const repo = listing.state
    // The current branch is the checked row in the tree; only a detached HEAD has none.
    if (repo.current === null) {
      nodes.push(notice('plain', text.detached(repo.detachedAt ?? ''), text))
    }
    if (repo.operation !== null) {
      nodes.push(notice('plain', text.operationInProgress(text.operation(repo.operation)), text))
    }
    if (repo.dirty) {
      nodes.push(notice('plain', text.dirty, text))
    }
    nodes.push(tree(listing, state.selected, state.collapsed, text))
  }
  menuNode = null
  if (listing?.ok === true && open !== null && state.selected !== null) {
    menuNode = menu(
      {
        branch: open,
        current: listing.state.current ?? text.currentBranch,
        blocked: blockedReason(listing.state, open, text),
        note: previewNote(state.preview, text),
        failure: state.failure,
        pending: state.pending,
        busy: state.busy
      },
      text
    )
    nodes.push(menuNode)
  }
  root.replaceChildren(...nodes)
  if (menuNode !== null && state.selected !== null) {
    placeMenu(menuNode, state.at, state.selected)
    if (state.byKeyboard) {
      menuNode.querySelector<HTMLElement>('.item:not(:disabled), .btn:not(:disabled)')?.focus()
    }
  }
}

document.head.append(el('style', { text: PANEL_STYLE }))
const root =
  document.getElementById('root') ?? document.body.appendChild(el('div', { attrs: { id: 'root' } }))

root.addEventListener('contextmenu', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('.row')
  if (row?.dataset.ref === undefined) {
    return
  }
  event.preventDefault()
  openMenu(row.dataset.ref, { x: event.clientX, y: event.clientY }, false)
})

root.addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  const group = target.closest('summary')?.parentElement?.dataset.group
  if (group !== undefined) {
    // The browser folds the <details> itself; remember it for the next render.
    if (state.collapsed.has(group)) {
      state.collapsed.delete(group)
    } else {
      state.collapsed.add(group)
    }
    return
  }
  const row = target.closest<HTMLElement>('.row')
  if (row?.dataset.ref !== undefined) {
    openMenu(row.dataset.ref, null, false)
    return
  }
  const action = target.closest<HTMLButtonElement>('[data-action]')
  if (action !== null && !action.disabled) {
    act(action.dataset.action)
  }
})

root.addEventListener('keydown', (event) => {
  const row = (event.target as HTMLElement).closest<HTMLElement>('.row')
  if (row?.dataset.ref !== undefined && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    openMenu(row.dataset.ref, null, true)
  }
})

document.addEventListener('mousedown', (event) => {
  const target = event.target as Node
  if (
    menuNode?.contains(target) ||
    (target instanceof Element && target.closest('.row') !== null)
  ) {
    return
  }
  if (state.selected !== null) {
    hideMenu()
  }
})

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.selected !== null) {
    closeMenu()
    render()
  }
})

orca.on('workspace.changed', ({ context }) => {
  if (!ready || (context?.workspaceId ?? null) === state.workspaceId) {
    return
  }
  closeMenu()
  void load()
})

void load()
