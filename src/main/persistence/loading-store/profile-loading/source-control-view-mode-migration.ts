import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { PersistedState } from '../../../../shared/orca-profiles/persisted-state-types'

/**
 * The list default was stored in every profile, so the tree default only lands through this
 * one-time flip; once the guard is saved, an explicit list choice sticks.
 */
export function migrateSourceControlViewModeToTree(settings: PersistedState['settings']): {
  mode: GlobalSettings['sourceControlViewMode']
  needsSave: boolean
} {
  const stored = settings?.sourceControlViewMode
  const defaulted = settings?.sourceControlViewModeDefaultedToTree === true
  const mode = defaulted && stored === 'list' ? 'list' : 'tree'
  return { mode, needsSave: !defaulted || stored !== mode }
}
