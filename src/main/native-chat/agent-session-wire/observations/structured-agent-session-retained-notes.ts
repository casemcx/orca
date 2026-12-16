import type {
  AgentSessionStatusEvent,
  AgentSessionStatusSummary
} from '../../../../shared/agent-session/agent-session-wire'
import type { AgentSessionConversationView } from '../../../../shared/agent-session/lifecycle/leases/agent-session-conversation-view'
import type { HostUsageLimitCut } from '../recovery/structured-agent-session-usage-limit-chain'
import type { AccountSwitchHold } from '../recovery/structured-agent-session-switch-verdicts'
import { sessionBotRequestHandles } from '../../../runtime/orchestration/db/bot-requests/open-bot-request-senders'
import type {
  StatusPublication,
  StructuredAgentSessionStatusFeedDeps
} from './structured-agent-session-status-feed-deps'
import { renamedStructuredStatusSummary } from './structured-agent-session-status-summary'

export function resolveStatusFeedUsageLimitContinue(
  deps: StructuredAgentSessionStatusFeedDeps,
  sessionId: string,
  cut: HostUsageLimitCut | null
): {
  switchHold: AccountSwitchHold
  switchHeld: boolean
  usageLimitContinue: AgentSessionStatusSummary['usageLimitContinue']
} {
  const switchHold = deps.switchHoldsEnd?.(sessionId, cut) ?? false
  const pendingSwitch = switchHold !== false && switchHold !== 'moved'
  const usageLimitContinue = pendingSwitch
    ? undefined
    : deps.readUsageLimitContinue?.(sessionId, cut)
  const switchHeld =
    pendingSwitch ||
    (switchHold === 'moved' &&
      (cut?.switchOnly ||
        cut?.signedOut !== undefined ||
        (usageLimitContinue?.state === 'scheduled' &&
          usageLimitContinue.limitedAccount === undefined &&
          (usageLimitContinue.continueAt ?? usageLimitContinue.resetsAt) <= deps.now())))
  return {
    switchHold,
    switchHeld,
    usageLimitContinue: switchHeld ? undefined : usageLimitContinue
  }
}

export function createRetainedNotesPublisher(args: {
  deps: () => StructuredAgentSessionStatusFeedDeps
  published: Map<string, StatusPublication>
  publishLive: (sessionId: string) => void
  sink: (
    summary: AgentSessionStatusSummary,
    location?: AgentSessionConversationView['location']
  ) => void
  broadcast: (event: AgentSessionStatusEvent) => void
}) {
  const publishRecordNotes = (sessionId: string): void => {
    const deps = args.deps()
    if (deps.sessions.has(sessionId)) {
      args.publishLive(sessionId)
      return
    }
    const publication = args.published.get(sessionId)
    const summary =
      publication && renamedStructuredStatusSummary(publication.summary, deps, sessionId)
    if (publication && summary) {
      args.published.set(sessionId, { ...publication, summary })
      if (summary.status !== null) {
        args.sink(
          summary,
          deps.rowRetired?.(sessionId) ? undefined : deps.getConversation(sessionId)?.location
        )
      }
      args.broadcast({ type: 'status', session: summary })
    }
  }

  const publishBotReplyWait = (handles: readonly string[]): void => {
    if (handles.length === 0) {
      return
    }
    const changed = new Set(handles)
    const sessionIds = new Set([...args.deps().sessions.keys(), ...args.published.keys()])
    for (const sessionId of sessionIds) {
      if (sessionBotRequestHandles(sessionId).some((handle) => changed.has(handle))) {
        publishRecordNotes(sessionId)
      }
    }
  }

  return { publishRecordNotes, publishBotReplyWait }
}
