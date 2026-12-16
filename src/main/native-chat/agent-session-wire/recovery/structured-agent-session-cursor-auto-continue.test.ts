import { describe, expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentSessionTurnCompletion } from '../../../../shared/agent-session/view/agent-session-turn-completion-wire'
import {
  CursorNativeChatAutoContinue,
  hasCursorRetriableErrorInTurn
} from './structured-agent-session-cursor-auto-continue'

const DEADLINE_ERROR =
  'Error: RetriableError: [deadline_exceeded] bidi_append_deadline_exceeded:\nappend seqno=77 (6 bytes) exceeded 60001ms deadline'

function assistantItem(
  itemId: string,
  text: string,
  turnItemId = 'turn-item-1',
  sequence = 2
): AgentJournalRenderItem {
  return {
    itemId,
    revision: 0,
    sequence,
    observedAt: 1_000 + sequence,
    turnScope: { kind: 'turn', turnItemId },
    body: {
      kind: 'message',
      role: 'assistant',
      blocks: [{ type: 'text', text }]
    }
  }
}

function turnItem(turnItemId: string, turnId: string, sequence = 1): AgentJournalRenderItem {
  return {
    itemId: turnItemId,
    revision: 1,
    sequence,
    observedAt: 1_000 + sequence,
    turnScope: { kind: 'thread' },
    body: {
      kind: 'turn',
      turnId,
      state: 'completed',
      outcome: 'success'
    }
  }
}

function completion(
  overrides: Partial<AgentSessionTurnCompletion> = {}
): AgentSessionTurnCompletion {
  return {
    scope: {
      executionHostId: 'local',
      wslDistro: null,
      workspaceId: 'ws-1',
      workspaceKind: 'git-worktree'
    },
    sessionId: 'session-1',
    turnId: 'turn-1',
    outcome: 'success',
    completedAt: 1_000,
    ...overrides
  }
}

function createHarness() {
  let nowMs = 1_000
  let nextTimerId = 1
  const timers = new Map<number, { runAt: number; run: () => void }>()
  let isCursor = true
  let eligible = true
  let hasError = true
  const sent: string[] = []
  const delays: number[] = []
  const exhausted: { sessionId: string; attempts: number }[] = []

  const controller = new CursorNativeChatAutoContinue({
    isCursorSession: () => isCursor,
    isSessionEligible: async () => eligible,
    turnHasRetriableError: async () => hasError,
    sendContinue: async (sessionId) => {
      sent.push(sessionId)
      return true
    },
    setTimer: (run, delayMs) => {
      delays.push(delayMs)
      const id = nextTimerId++
      timers.set(id, { runAt: nowMs + delayMs, run })
      return {
        cancel: () => {
          timers.delete(id)
        }
      }
    },
    onExhausted: (sessionId, attempts) => {
      exhausted.push({ sessionId, attempts })
    }
  })

  const flushMicrotasks = async (): Promise<void> => {
    for (let i = 0; i < 6; i += 1) {
      await Promise.resolve()
    }
  }

  const advanceBy = async (ms: number): Promise<void> => {
    await flushMicrotasks()
    const target = nowMs + ms
    for (;;) {
      let next: { id: number; runAt: number; run: () => void } | null = null
      for (const [id, entry] of timers) {
        if (entry.runAt <= target && (!next || entry.runAt < next.runAt)) {
          next = { id, ...entry }
        }
      }
      if (!next) {
        nowMs = target
        return
      }
      timers.delete(next.id)
      nowMs = next.runAt
      next.run()
      await flushMicrotasks()
    }
  }

  return {
    controller,
    sent,
    delays,
    exhausted,
    advanceBy,
    flushMicrotasks,
    pendingTimerCount: () => timers.size,
    setCursor: (value: boolean) => {
      isCursor = value
    },
    setEligible: (value: boolean) => {
      eligible = value
    },
    setHasError: (value: boolean) => {
      hasError = value
    }
  }
}

describe('cursor native chat auto-continue', () => {
  it('detects Cursor retriable transport errors in assistant replies and failures without matching code blocks or earlier turns', () => {
    expect(
      hasCursorRetriableErrorInTurn({
        turnId: 'turn-1',
        items: [turnItem('turn-item-1', 'turn-1', 1), assistantItem('msg-1', DEADLINE_ERROR)]
      })
    ).toBe(true)

    expect(
      hasCursorRetriableErrorInTurn({
        turnId: 'turn-1',
        items: [],
        failure: {
          kind: 'providerResponseFailed',
          detail: { audience: 'person', text: DEADLINE_ERROR }
        }
      })
    ).toBe(true)

    // Fenced code blocks quoting the error must not trigger auto-continue.
    expect(
      hasCursorRetriableErrorInTurn({
        turnId: 'turn-1',
        items: [
          turnItem('turn-item-1', 'turn-1', 1),
          assistantItem('msg-1', `Here is the error:\n\`\`\`text\n${DEADLINE_ERROR}\n\`\`\``)
        ]
      })
    ).toBe(false)

    // Error from an earlier turn must not trigger when the latest turn finished normally.
    expect(
      hasCursorRetriableErrorInTurn({
        turnId: 'turn-2',
        items: [
          turnItem('turn-item-1', 'turn-1', 1),
          assistantItem('msg-1', DEADLINE_ERROR, 'turn-item-1', 2),
          turnItem('turn-item-2', 'turn-2', 3),
          assistantItem('msg-2', 'Committed cleanly.', 'turn-item-2', 4)
        ]
      })
    ).toBe(false)

    // Usage limits belong to usage-limit auto-continue, not Cursor transport retries.
    expect(
      hasCursorRetriableErrorInTurn({
        turnId: 'turn-1',
        items: [turnItem('turn-item-1', 'turn-1', 1), assistantItem('msg-1', DEADLINE_ERROR)],
        failure: { kind: 'usageLimitReached' }
      })
    ).toBe(false)
  })

  it('retries up to 10 consecutive failures with exponential backoff despite repeated streaming observations, then resets on user turn', async () => {
    const h = createHarness()

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      h.controller.observeRunning('session-1', false)
      h.controller.observeCompletion(completion({ turnId: `turn-${attempt}` }))
      await h.advanceBy(20_000)
      expect(h.sent).toHaveLength(attempt)

      // Simulate multiple streaming publications while the retry turn runs.
      h.controller.observeRunning('session-1', true)
      h.controller.observeRunning('session-1', true)
      h.controller.observeRunning('session-1', true)
    }

    expect(h.delays.slice(0, 5)).toEqual([2_000, 4_000, 8_000, 15_000, 15_000])

    // 11th consecutive failure hits the ceiling.
    h.controller.observeRunning('session-1', false)
    h.controller.observeCompletion(completion({ turnId: 'turn-11' }))
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(10)
    expect(h.exhausted).toEqual([{ sessionId: 'session-1', attempts: 10 }])

    // Manual user turn starts fresh and resets the 10-attempt budget.
    h.controller.observeRunning('session-1', true)
    h.controller.observeRunning('session-1', false)
    h.controller.observeCompletion(completion({ turnId: 'turn-12' }))
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(11)
  })

  it('resets after a clean completion and skips cancellations, prompts, manual interrupts, and non-cursor chats', async () => {
    const h = createHarness()

    for (let i = 1; i <= 6; i += 1) {
      h.controller.observeRunning('session-1', false)
      h.controller.observeCompletion(completion({ turnId: `fail-${i}` }))
      await h.advanceBy(20_000)
      h.controller.observeRunning('session-1', true)
    }
    expect(h.sent).toHaveLength(6)

    // Clean completion resets the consecutive counter.
    h.setHasError(false)
    h.controller.observeRunning('session-1', false)
    h.controller.observeCompletion(completion({ turnId: 'clean-1' }))
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(6)

    // Pending retry is cancelled if user starts a new turn before backoff elapses.
    h.setHasError(true)
    h.controller.observeCompletion(completion({ turnId: 'fail-after-clean' }))
    await h.advanceBy(1_000)
    expect(h.pendingTimerCount()).toBe(1)
    h.controller.observeRunning('session-1', true)
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(6)

    // User cancellation and awaitingUser prompts never trigger auto-continue.
    h.controller.observeRunning('session-1', false)
    h.controller.observeCompletion(completion({ turnId: 'cancel-1', outcome: 'cancellation' }))
    h.controller.observeCompletion(completion({ turnId: 'prompt-1', awaitingUser: true }))
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(6)

    // Non-cursor sessions never trigger auto-continue.
    h.setCursor(false)
    h.controller.observeCompletion(completion({ turnId: 'other-provider-1' }))
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(6)
    expect(h.pendingTimerCount()).toBe(0)
  })
})
