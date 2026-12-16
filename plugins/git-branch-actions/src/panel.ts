// An HTML panel: Orca serves a page that loads this file as a module and injects `window.orca`
// before it runs. It only draws and asks; every git call goes through the worker
// (`orca.plugin.request`), typed by src/protocol.ts.
import { findBranch } from './panel-copy'
import { render } from './panel-render'
import { closeMenu, currentBranch, hideMenu, state } from './panel-state'
import { PANEL_STYLE } from './panel-style'
import { el } from './panel-view'
import type { BranchAction, BranchActionResult } from './protocol'

const REQUEST = {
  merge: 'branch.merge',
  rebase: 'branch.rebase',
  checkout: 'branch.checkout'
} as const

/** False until the first read settles, so the context every subscriber gets first is not read twice. */
let ready = false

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
  const branch = state.listing?.ok === true ? findBranch(state.listing, ref) : null
  // The current branch's menu is fetch / update / push; a merge preview does not belong there.
  if (id === null || branch?.current) {
    return
  }
  void orca.plugin
    .request('branch.preview', { workspaceId: id, ref, locale: orca.locale }, { timeoutMs: 60000 })
    .then((answer) => {
      if (state.selected === ref && state.pending === null) {
        state.preview = answer
        render()
      }
    })
    .catch(() => undefined)
}

/** Opens the confirm step for Update or Push of the branch checked out here. */
function askCurrent(action: 'pull' | 'push'): void {
  const branch = currentBranch()
  if (branch === null || state.busy) {
    return
  }
  state.selected = branch.ref
  state.at = null
  state.byKeyboard = true
  state.preview = null
  state.pending = action
  state.failure = null
  state.notice = null
  render()
}

function requestAction(
  action: BranchAction,
  workspaceId: string,
  ref: string
): Promise<BranchActionResult> {
  const locale = orca.locale
  const timeoutMs = 120000
  if (action === 'fetch') {
    return orca.plugin.request('repo.fetch', { workspaceId, locale }, { timeoutMs })
  }
  if (action === 'pull') {
    return orca.plugin.request('repo.pull', { workspaceId, locale }, { timeoutMs })
  }
  if (action === 'push') {
    return orca.plugin.request('branch.push', { workspaceId, ref, locale }, { timeoutMs })
  }
  return orca.plugin.request(REQUEST[action], { workspaceId, ref, locale }, { timeoutMs })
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
    const answer = await requestAction(action, id, ref)
    if (answer.ok) {
      state.notice = {
        tone: answer.outcome === 'conflicts' ? 'warning' : 'success',
        text: answer.message
      }
      closeMenu()
    } else if (action === 'fetch') {
      state.notice = { tone: 'danger', text: answer.message }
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
  if (action === 'fetch') {
    closeMenu()
    void run('fetch', '')
    return
  }
  if (action === 'pull-current') {
    askCurrent('pull')
    return
  }
  if (action === 'push-current') {
    askCurrent('push')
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
  } else if (
    action === 'merge' ||
    action === 'rebase' ||
    action === 'checkout' ||
    action === 'pull' ||
    action === 'push'
  ) {
    state.pending = action
    state.failure = null
    render()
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
    state.menuNode?.contains(target) ||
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
