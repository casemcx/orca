import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { nativeChatSendsWithModEnter } from '../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import type { SettingsSearchEntry } from '../search/settings-search'

export function chatQueueFollowUpsSearchEntry(
  entry: SettingsSearchEntry,
  sendWithModEnter: boolean = nativeChatSendsWithModEnter(useAppStore.getState().settings),
  t: Translate = translate
): SettingsSearchEntry {
  if (!sendWithModEnter) {
    return entry
  }
  return {
    ...entry,
    description: t(
      'components.settings.nativeChat.followUpBehaviorCopyModEnter',
      'Hold messages and images until the turn ends. Cmd/Ctrl+Shift+Enter reverses this for one message. With an empty box, Cmd/Ctrl+Enter sends the first queued message now.'
    )
  }
}
