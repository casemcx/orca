import type { AgentDotState } from '@/components/agent/status/AgentStateDot'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export const SUMMARY_STATE_ORDER: readonly AgentDotState[] = [
  'waiting',
  'blocked',
  'permission',
  // Failures outrank live work, but pending questions come first.
  'failed',
  'working',
  'monitoring',
  'awaiting-reply',
  'unconfirmed',
  // A user stop is neither new work nor clean completion.
  'interrupted',
  'done',
  // A held but silent pane ranks above idle and below every reporting state.
  'unverifiable',
  'idle'
]

// Per-state plural keys let locales inflect the status word for its count.
export function formatStateCount(
  state: AgentDotState,
  count: number,
  t: Translate = translate
): string {
  switch (state) {
    case 'waiting':
      return t('sidebar.agentSummary.stateCount.waiting', '{{count}} waiting', {
        count,
        defaultValue_one: '{{count}} waiting'
      })
    case 'blocked':
      return t('sidebar.agentSummary.stateCount.blocked', '{{count}} blocked', {
        count,
        defaultValue_one: '{{count}} blocked'
      })
    case 'interrupted':
      return t('sidebar.agentSummary.stateCount.interrupted', '{{count}} interrupted', {
        count,
        defaultValue_one: '{{count}} interrupted'
      })
    case 'failed':
      return t('sidebar.agentSummary.stateCount.failed', '{{count}} failed', {
        count,
        defaultValue_one: '{{count}} failed'
      })
    case 'working':
      return t('sidebar.agentSummary.stateCount.working', '{{count}} working', {
        count,
        defaultValue_one: '{{count}} working'
      })
    case 'monitoring':
      return t('sidebar.agentSummary.stateCount.monitoring', '{{count}} monitoring', {
        count,
        defaultValue_one: '{{count}} monitoring'
      })
    case 'awaiting-reply':
      return t('sidebar.agentSummary.stateCount.awaitingReply', '{{count}} waiting for reply', {
        count,
        defaultValue_one: '{{count}} waiting for reply'
      })
    case 'done':
      return t('sidebar.agentSummary.stateCount.done', '{{count}} done', {
        count,
        defaultValue_one: '{{count}} done'
      })
    case 'idle':
      return t('sidebar.agentSummary.stateCount.idle', '{{count}} idle', {
        count,
        defaultValue_one: '{{count}} idle'
      })
    case 'unverifiable':
      return t('sidebar.agentSummary.stateCount.notReporting', '{{count}} not reporting', {
        count,
        defaultValue_one: '{{count}} not reporting'
      })
    case 'unconfirmed':
      return t('sidebar.agentSummary.stateCount.unconfirmed', '{{count}} unconfirmed', {
        count,
        defaultValue_one: '{{count}} unconfirmed'
      })
    case 'permission':
      return t('sidebar.agentSummary.stateCount.needsAttention', '{{count}} needs attention', {
        count,
        defaultValue_one: '{{count}} needs attention'
      })
  }
}
