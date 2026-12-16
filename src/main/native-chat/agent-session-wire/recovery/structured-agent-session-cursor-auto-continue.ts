import {
  CURSOR_AUTO_CONTINUE_MAX_ATTEMPTS,
  cursorAutoContinueBackoffMs
} from '../../../cursor/cursor-retriable-error'
import type { AgentSessionTurnCompletion } from '../../../../shared/agent-session/view/agent-session-turn-completion-wire'
import {
  hasCursorRetriableErrorInTurn,
  isNonRetriableCursorFailureKind
} from './structured-agent-session-cursor-auto-continue-detection'

export { hasCursorRetriableErrorInTurn }

type TimerHandle = { cancel: () => void }

export type CursorNativeChatAutoContinueDeps = {
  isCursorSession(sessionId: string): boolean
  isSessionEligible(sessionId: string, turnId: string): Promise<boolean>
  turnHasRetriableError(completion: AgentSessionTurnCompletion): Promise<boolean>
  sendContinue(sessionId: string): Promise<boolean>
  setTimer(run: () => void, delayMs: number): TimerHandle
  onExhausted?: (sessionId: string, attempts: number) => void
  onSendError?: (sessionId: string, error: unknown) => void
}

type SessionRetryState = {
  epoch: number
  attempts: number
  exhausted: boolean
  isRunning: boolean
  awaitingOurTurnStart: boolean
  sending: boolean
  lastHandledTurnId: string | null
  backoffTimer: TimerHandle | null
}

/** Auto-continues Cursor native-chat sessions after retriable transport disconnects, stopping after 10 consecutive failures. */
export class CursorNativeChatAutoContinue {
  private readonly states = new Map<string, SessionRetryState>()
  private disposed = false

  constructor(private readonly deps: CursorNativeChatAutoContinueDeps) {}

  observeCompletion(completion: AgentSessionTurnCompletion): void {
    if (this.disposed) {
      return
    }
    const { sessionId, turnId, outcome, awaitingUser, failure } = completion
    if (!this.deps.isCursorSession(sessionId)) {
      return
    }
    if (outcome === 'cancellation' || outcome === 'superseded') {
      this.forgetSession(sessionId)
      return
    }
    if (awaitingUser) {
      const existing = this.states.get(sessionId)
      if (existing) {
        existing.backoffTimer?.cancel()
        existing.backoffTimer = null
        existing.awaitingOurTurnStart = false
        existing.epoch += 1
      }
      return
    }
    if (outcome !== 'success' && outcome !== 'failure') {
      return
    }
    if (isNonRetriableCursorFailureKind(failure)) {
      this.forgetSession(sessionId)
      return
    }

    let state = this.states.get(sessionId)
    if (!state) {
      state = {
        epoch: 0,
        attempts: 0,
        exhausted: false,
        isRunning: false,
        awaitingOurTurnStart: false,
        sending: false,
        lastHandledTurnId: null,
        backoffTimer: null
      }
      this.states.set(sessionId, state)
    }
    state.isRunning = false
    state.awaitingOurTurnStart = false
    state.backoffTimer?.cancel()
    state.backoffTimer = null
    state.epoch += 1
    const capturedEpoch = state.epoch

    void this.evaluateCompletion(sessionId, turnId, completion, state, capturedEpoch)
  }

  observeRunning(sessionId: string, running: boolean): void {
    if (this.disposed) {
      return
    }
    const state = this.states.get(sessionId)
    if (!state) {
      return
    }
    if (!running) {
      state.isRunning = false
      return
    }
    if (state.isRunning) {
      return
    }
    state.isRunning = true
    if (state.awaitingOurTurnStart) {
      state.awaitingOurTurnStart = false
      return
    }
    // A new turn not started by auto-continue (user message or queued item) resets the budget.
    this.forgetSession(sessionId)
  }

  observeClosed(sessionId: string): void {
    this.forgetSession(sessionId)
  }

  forgetSession(sessionId: string): void {
    const state = this.states.get(sessionId)
    if (!state) {
      return
    }
    state.epoch += 1
    state.backoffTimer?.cancel()
    state.backoffTimer = null
    this.states.delete(sessionId)
  }

  dispose(): void {
    this.disposed = true
    for (const sessionId of this.states.keys()) {
      this.forgetSession(sessionId)
    }
  }

  private async evaluateCompletion(
    sessionId: string,
    turnId: string,
    completion: AgentSessionTurnCompletion,
    state: SessionRetryState,
    capturedEpoch: number
  ): Promise<void> {
    let hasError = false
    try {
      hasError = await this.deps.turnHasRetriableError(completion)
    } catch (error) {
      this.deps.onSendError?.(sessionId, error)
      return
    }
    if (
      this.disposed ||
      this.states.get(sessionId) !== state ||
      state.epoch !== capturedEpoch ||
      !this.deps.isCursorSession(sessionId)
    ) {
      return
    }
    if (!hasError) {
      this.forgetSession(sessionId)
      return
    }
    if (state.exhausted || state.lastHandledTurnId === turnId) {
      return
    }
    if (state.attempts >= CURSOR_AUTO_CONTINUE_MAX_ATTEMPTS) {
      state.exhausted = true
      this.deps.onExhausted?.(sessionId, state.attempts)
      return
    }
    const delayMs = cursorAutoContinueBackoffMs(state.attempts + 1)
    state.backoffTimer?.cancel()
    state.backoffTimer = this.deps.setTimer(() => {
      state.backoffTimer = null
      void this.dispatchContinue(sessionId, turnId, state, capturedEpoch)
    }, delayMs)
  }

  private async dispatchContinue(
    sessionId: string,
    turnId: string,
    state: SessionRetryState,
    capturedEpoch: number
  ): Promise<void> {
    if (
      this.disposed ||
      this.states.get(sessionId) !== state ||
      state.epoch !== capturedEpoch ||
      state.sending ||
      state.exhausted ||
      !this.deps.isCursorSession(sessionId)
    ) {
      return
    }
    let eligible = false
    try {
      eligible = await this.deps.isSessionEligible(sessionId, turnId)
    } catch (error) {
      this.deps.onSendError?.(sessionId, error)
      return
    }
    if (
      !eligible ||
      this.disposed ||
      this.states.get(sessionId) !== state ||
      state.epoch !== capturedEpoch ||
      state.sending ||
      state.exhausted
    ) {
      return
    }
    if (state.attempts >= CURSOR_AUTO_CONTINUE_MAX_ATTEMPTS) {
      state.exhausted = true
      this.deps.onExhausted?.(sessionId, state.attempts)
      return
    }

    state.attempts += 1
    state.lastHandledTurnId = turnId
    state.sending = true
    state.awaitingOurTurnStart = true
    try {
      const sent = await this.deps.sendContinue(sessionId)
      if (!sent && this.states.get(sessionId) === state) {
        state.awaitingOurTurnStart = false
      }
    } catch (error) {
      if (this.states.get(sessionId) === state) {
        state.awaitingOurTurnStart = false
      }
      this.deps.onSendError?.(sessionId, error)
    } finally {
      state.sending = false
    }
  }
}
