import { useAppStore } from '@/store'
import { openNewTerminalTabInWorkspace } from '@/store/terminals/tabs/creation/terminal-active-workspace-creation'
import type { ActiveRightSidebarTab } from '../../../../../shared/ui-chrome/ui-chrome-types'
import { NEW_TERMINAL_ACTIVITY_ID, type ActivityBarItem } from './activity-bar-buttons'

export function openNewTerminalInCurrentWorkspace(): void {
  const state = useAppStore.getState()
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return
  }
  const groupId =
    state.activeGroupIdByWorktree[worktreeId] ?? state.groupsByWorktree[worktreeId]?.[0]?.id
  void openNewTerminalTabInWorkspace(useAppStore.getState, worktreeId, groupId)
}

export function runActivityBarItem(
  item: ActivityBarItem,
  fromKeyboard: boolean,
  selectTab: (tab: ActiveRightSidebarTab, fromKeyboard: boolean) => void
): void {
  if (item.id === NEW_TERMINAL_ACTIVITY_ID) {
    openNewTerminalInCurrentWorkspace()
    return
  }
  selectTab(item.id, fromKeyboard)
}
