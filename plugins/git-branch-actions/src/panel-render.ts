// Draws the panel from the current state.
import {
  blockedReason,
  findBranch,
  previewNote,
  pullBlocked,
  pushBlocked,
  syncNotes
} from './panel-copy'
import { menu, placeMenu } from './panel-menu'
import { currentBranch, state, text } from './panel-state'
import { empty, head, notice, tree } from './panel-view'

export function render(): void {
  const root = document.getElementById('root')
  if (root === null) {
    return
  }
  const { listing } = state
  const repo = listing?.ok === true ? listing.state : null
  const here = listing?.ok === true ? currentBranch() : null
  const remoteNames = listing?.ok === true ? listing.remotes.map((remote) => remote.name) : []
  const pullBlock = here !== null && repo !== null ? pullBlocked(repo, here, text) : null
  const pushBlock =
    here !== null && repo !== null ? pushBlocked(repo, here, remoteNames, text) : null
  const away = repo?.current === null ? text.detached(repo.detachedAt ?? '') : null
  const nodes: Node[] = [
    head(
      {
        disabled: state.loading || state.busy || state.workspaceId === null,
        loading: state.loading,
        fetchDisabled: listing?.ok === true && remoteNames.length === 0,
        pullDisabled: here === null || pullBlock !== null,
        pushDisabled: here === null || pushBlock !== null,
        fetchTitle: listing?.ok === true && remoteNames.length === 0 ? text.noRemote : text.fetch,
        pullTitle: pullBlock ?? away ?? text.pull,
        pushTitle: pushBlock ?? away ?? text.push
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
  if (listing?.ok === true && repo !== null) {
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
  state.menuNode = null
  if (listing?.ok === true && open !== null && state.selected !== null) {
    state.menuNode = menu(
      {
        branch: open,
        current: listing.state.current ?? text.currentBranch,
        remotes: remoteNames,
        blocked: blockedReason(listing.state, open, text),
        pullBlocked: pullBlocked(listing.state, open, text),
        pushBlocked: pushBlocked(listing.state, open, remoteNames, text),
        syncNotes: open.current ? syncNotes(listing.state, open, remoteNames, text) : [],
        note: previewNote(state.preview, text),
        failure: state.failure,
        pending: state.pending,
        busy: state.busy
      },
      text
    )
    nodes.push(state.menuNode)
  }
  root.replaceChildren(...nodes)
  if (state.menuNode !== null && state.selected !== null) {
    placeMenu(state.menuNode, state.at, state.selected)
    if (state.byKeyboard) {
      state.menuNode
        .querySelector<HTMLElement>('.item:not(:disabled), .btn:not(:disabled)')
        ?.focus()
    }
  }
}
