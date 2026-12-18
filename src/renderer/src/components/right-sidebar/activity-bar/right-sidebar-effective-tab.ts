import type { ActiveRightSidebarTab } from '../../../../../shared/ui-chrome/ui-chrome-types'
import { isSidebarActivityTab, type ActivityBarItem } from './activity-bar-buttons'

type ResolveRightSidebarEffectiveTabParams = {
  normalizedActiveTab: ActiveRightSidebarTab
  visibleItems: readonly Pick<ActivityBarItem, 'id'>[]
  activeFolderWorkspaceKey: string | null
  rememberedFolderTab: ActiveRightSidebarTab | null | undefined
  /** A bot's page opens on its first tab (Activity) until a tab is picked there. */
  leadWithFirstTab?: boolean
}

export function resolveRightSidebarEffectiveTab({
  normalizedActiveTab,
  visibleItems,
  activeFolderWorkspaceKey,
  rememberedFolderTab,
  leadWithFirstTab = false
}: ResolveRightSidebarEffectiveTabParams): ActiveRightSidebarTab {
  if (visibleItems.length === 0) {
    throw new Error('Right sidebar activity items must include at least one visible tab')
  }

  const isVisible = (tab: ActiveRightSidebarTab): boolean =>
    visibleItems.some((item) => item.id === tab)

  if (activeFolderWorkspaceKey && rememberedFolderTab && isVisible(rememberedFolderTab)) {
    return rememberedFolderTab
  }

  const firstPanel = (): ActiveRightSidebarTab => {
    const panel = visibleItems.find((item) => isSidebarActivityTab(item.id))
    if (!panel || !isSidebarActivityTab(panel.id)) {
      throw new Error('Right sidebar activity items must include a panel tab')
    }
    return panel.id
  }

  if (leadWithFirstTab) {
    return firstPanel()
  }

  if (isVisible(normalizedActiveTab)) {
    return normalizedActiveTab
  }

  return firstPanel()
}
