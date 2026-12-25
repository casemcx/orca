import { randomUUID } from 'node:crypto'
import { CURSOR_AUTO_CONTINUE_MESSAGE } from '../../../cursor/cursor-retriable-error'
import { createStructuredAgentSessionOperationId } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { structuredAgentSessionMessageSendMutation } from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import type { AgentSessionTurnCompletion } from '../../../../shared/agent-session/view/agent-session-turn-completion-wire'
import { retainedStructuredAgentSessionWork } from '../delivery/structured-agent-session-outgrown-retirement'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import { structuredAgentSessionConversationFence } from '../host/structured-agent-session-provider-child'
import type { StructuredAgentSessionMutationContext } from '../operations/structured-agent-session-mutation-context'
import { structuredAgentSessionChildHasOpenWork } from '../termination/structured-agent-session-idle-sweep'
import { CursorNativeChatAutoContinue } from './structured-agent-session-cursor-auto-continue'
import { startStructuredAgentSessionIdleCompaction } from './structured-agent-session-idle-compaction'
import {
  failureHasCursorRetriableError,
  hasCursorRetriableErrorInTurn
} from './structured-agent-session-cursor-auto-continue-detection'

const CURSOR_AUTO_CONTINUE_CALLER = { callerKey: 'trusted-local:cursor-auto-continue' }
const TURN_TAIL_HISTORY_LIMIT = 30

function unrefTimer(run: () => void, delayMs: number): { cancel: () => void } {
  const timer = setTimeout(run, delayMs)
  timer.unref?.()
  return { cancel: () => clearTimeout(timer) }
}

/** Reads the host lazily: it starts while the host is still being built. */
export function startStructuredAgentSessionCursorAutoContinue(
  hostContext: () => StructuredAgentSessionMutationContext,
  host: StructuredAgentSessionHost
): { dispose: () => void } {
  let built: StructuredAgentSessionMutationContext | undefined
  const ctx = () => (built ??= hostContext())

  const isCursorSession = (sessionId: string): boolean => {
    const { store } = ctx().deps
    const record = store.getRecord(sessionId)
    return record?.provider === 'cursor' && !store.isSessionExplicitlyClosed(sessionId)
  }

  const isSessionEligible = async (sessionId: string, turnId: string): Promise<boolean> => {
    const context = ctx()
    const { store, usageLimitAutoContinue } = context.deps
    const record = store.getRecord(sessionId)
    if (
      record?.provider !== 'cursor' ||
      store.isSessionExplicitlyClosed(sessionId) ||
      usageLimitAutoContinue?.isWorkspaceAsleep(
        record.location.workspaceId,
        record.location.executionHostId
      ) === true
    ) {
      return false
    }
    const { journal } = await context.conversation(sessionId)
    const [turn, pending, queued, namedTurn] = await Promise.all([
      journal.reads.newestTurn(),
      journal.reads.pendingSubmissions(),
      journal.queuedMessages.list(),
      journal.reads.namedTurn(turnId)
    ])
    if (
      pending.length > 0 ||
      queued.length > 0 ||
      turn?.state === 'running' ||
      (namedTurn.scope !== null && turn?.turnId !== turnId)
    ) {
      return false
    }
    const work = retainedStructuredAgentSessionWork(context, sessionId)
    return !structuredAgentSessionChildHasOpenWork(work, await work.currentWork())
  }

  const turnHasRetriableError = async (
    completion: AgentSessionTurnCompletion
  ): Promise<boolean> => {
    if (failureHasCursorRetriableError(completion.failure)) {
      return true
    }
    const context = ctx()
    const { journal } = await context.conversation(completion.sessionId)
    const [frame, namedTurn] = await Promise.all([
      journal.history({ direction: 'tail', limit: TURN_TAIL_HISTORY_LIMIT }),
      journal.reads.namedTurn(completion.turnId)
    ])
    return hasCursorRetriableErrorInTurn({
      failure: completion.failure,
      items: frame.result.page.items,
      turnId: completion.turnId,
      turnItemId: namedTurn.scope?.turnItemId ?? null
    })
  }

  const sendContinue = async (sessionId: string): Promise<boolean> => {
    const context = ctx()
    const mutation = structuredAgentSessionMessageSendMutation({
      sessionId,
      clientOperationId: createStructuredAgentSessionOperationId(randomUUID, context.now()),
      expectedRuntimeFence: structuredAgentSessionConversationFence(context.deps.store, sessionId),
      body: {
        kind: 'message',
        role: 'user',
        blocks: [{ type: 'text', text: CURSOR_AUTO_CONTINUE_MESSAGE }]
      }
    })
    const result = await host.send(CURSOR_AUTO_CONTINUE_CALLER, mutation)
    if (!result.ok) {
      context.deps.logger.warn('cursor auto-continue send refused', {
        scope: 'cursor-auto-continue',
        sessionId,
        refusal: result.refusal
      })
      return false
    }
    return true
  }

  const controller = new CursorNativeChatAutoContinue({
    isCursorSession,
    isSessionEligible,
    turnHasRetriableError,
    sendContinue,
    setTimer: unrefTimer,
    onExhausted: (sessionId, attempts) => {
      ctx().deps.logger.warn('stopped after consecutive retriable failures', {
        scope: 'cursor-auto-continue',
        sessionId,
        attempts
      })
    },
    onSendError: (sessionId, error) => {
      ctx().deps.logger.warn('cursor auto-continue failed', {
        scope: 'cursor-auto-continue',
        sessionId,
        error
      })
    }
  })

  const unsubscribe = host.subscribeTurnCompletions({
    id: 'host-cursor-auto-continue',
    emit: (event) => {
      if (event.type === 'completion') {
        controller.observeCompletion(event.completion)
      }
    },
    onObserved: (sessionId, running) => {
      controller.observeRunning(sessionId, running)
    },
    onClosed: (sessionId) => {
      controller.observeClosed(sessionId)
    }
  })

  return {
    dispose: () => {
      unsubscribe()
      controller.dispose()
    }
  }
}

export function startStructuredAgentSessionBackgroundTasks(
  hostContext: () => StructuredAgentSessionMutationContext,
  host: StructuredAgentSessionHost
): { dispose: () => void } {
  const tasks = [
    startStructuredAgentSessionIdleCompaction(hostContext, host),
    startStructuredAgentSessionCursorAutoContinue(hostContext, host)
  ]
  return { dispose: () => tasks.forEach((task) => task.dispose()) }
}
