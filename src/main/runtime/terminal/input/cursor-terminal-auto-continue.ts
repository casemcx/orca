import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE } from '../../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { findTerminalWaitBlockedSignal } from '../../agent-state-rules/blocked-text-layer'

export const CURSOR_TERMINAL_AUTO_CONTINUE_MAX_ATTEMPTS = 10
export const CURSOR_TERMINAL_AUTO_CONTINUE_MESSAGE = NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE

const SETTLE_DELAY_MS = 1_000
const INITIAL_BACKOFF_MS = 2_000
const MAX_BACKOFF_MS = 15_000
const TAIL_LINES_ABOVE_PROMPT = 6

// Anchor to line start (allowing status glyphs) so source code or diff lines mentioning RetriableError do not trigger.
const CURSOR_RETRIABLE_ERROR_LINE_RE =
  /^\s*(?:[✗✖×✕⚠•▸►●]\s*)?(?:Error:\s*RetriableError:|RetriableError:\s*\[|(?:Error:\s*)?(?:\[[^\]]+\]\s*)?HTTP\/2 keepalive ping timed out\b)/i

const FAST_ERROR_HINT_RE = /retriableerror|keepalive ping timed out/i
const CURSOR_PROMPT_LINE_RE = /^\s*→(?:\s|$)/
const BRAILLE_SPINNER_RE = /[⠁-⣿]/
const BUSY_TAIL_LINES = 10

type CursorScreenState = 'idle' | 'live' | 'blocked' | null

function findCursorPromptIndex(screenLines: readonly string[]): number {
  for (let i = screenLines.length - 1; i >= 0; i -= 1) {
    if (CURSOR_PROMPT_LINE_RE.test(screenLines[i]!)) {
      return i
    }
  }
  return -1
}

/** Classify cursor-agent's visible screen even after the startup banner scrolls off long sessions. */
export function classifyCursorTerminalScreen(screenLines: readonly string[]): CursorScreenState {
  const normalized = screenLines.join('\n').toLowerCase()
  if (findTerminalWaitBlockedSignal(normalized, { wholeText: true }) !== null) {
    return 'blocked'
  }
  const promptIndex = findCursorPromptIndex(screenLines)
  if (promptIndex === -1) {
    return null
  }
  const start = Math.max(0, promptIndex - BUSY_TAIL_LINES)
  for (let i = start; i < screenLines.length; i += 1) {
    const line = screenLines[i]!
    if (BRAILLE_SPINNER_RE.test(line) || line.toLowerCase().includes('ctrl+c to stop')) {
      return 'live'
    }
  }
  return 'idle'
}

export function isCursorRetriableErrorLine(line: string): boolean {
  return CURSOR_RETRIABLE_ERROR_LINE_RE.test(line)
}

/** True when cursor-agent's idle composer sits right below a retriable transport error line. */
export function hasCursorRetriableErrorBeforePrompt(screenLines: readonly string[]): boolean {
  const promptIndex = findCursorPromptIndex(screenLines)
  if (promptIndex <= 0) {
    return false
  }
  let checked = 0
  for (let i = promptIndex - 1; i >= 0 && checked < TAIL_LINES_ABOVE_PROMPT; i -= 1) {
    const line = screenLines[i]!
    if (line.trim().length === 0) {
      continue
    }
    checked += 1
    if (CURSOR_RETRIABLE_ERROR_LINE_RE.test(line)) {
      return true
    }
  }
  return false
}

export function cursorTerminalAutoContinueBackoffMs(attempt: number): number {
  const step = Math.max(1, Math.trunc(attempt))
  return Math.min(INITIAL_BACKOFF_MS * 2 ** (step - 1), MAX_BACKOFF_MS)
}

type TimerHandle = { cancel: () => void }

export type CursorTerminalAutoContinueDeps = {
  isCursorPty(ptyId: string): boolean
  getPtyGeneration(ptyId: string): number
  readScreenLines(ptyId: string): readonly string[] | null
  getTerminalHandle(ptyId: string): string | null
  readLastDrivingInputAt(ptyId: string): number | null
  sendContinuePrompt(handle: string, prompt: string): Promise<void>
  now(): number
  setTimer(run: () => void, delayMs: number): TimerHandle
  onExhausted?: (ptyId: string, attempts: number) => void
  onSendError?: (ptyId: string, error: unknown) => void
}

type PtyRetryState = {
  generation: number
  attempts: number
  exhausted: boolean
  awaitingOutcome: boolean
  sending: boolean
  pendingErrorAt: number | null
  settleTimer: TimerHandle | null
  backoffTimer: TimerHandle | null
}

/** Auto-continues cursor-agent terminal PTYs after retriable transport disconnects, stopping after 10 consecutive failures. */
export class CursorTerminalAutoContinue {
  private readonly states = new Map<string, PtyRetryState>()

  constructor(private readonly deps: CursorTerminalAutoContinueDeps) {}

  observeOutput(
    ptyId: string,
    normalizedText: string,
    newlyCompletedLines: readonly string[],
    partialLine: string,
    at: number
  ): void {
    if (!this.deps.isCursorPty(ptyId)) {
      return
    }
    const generation = this.deps.getPtyGeneration(ptyId)
    let state = this.states.get(ptyId)
    if (state && state.generation !== generation) {
      this.forgetPty(ptyId)
      state = undefined
    }

    const sawError =
      FAST_ERROR_HINT_RE.test(normalizedText) ||
      newlyCompletedLines.some(isCursorRetriableErrorLine) ||
      isCursorRetriableErrorLine(partialLine)

    if (!sawError && !state) {
      return
    }

    if (!state) {
      state = {
        generation,
        attempts: 0,
        exhausted: false,
        awaitingOutcome: false,
        sending: false,
        pendingErrorAt: null,
        settleTimer: null,
        backoffTimer: null
      }
      this.states.set(ptyId, state)
    }

    if (sawError && !state.exhausted) {
      state.pendingErrorAt = at
    }

    // Do not reset an armed backoff countdown on minor TUI redraws; evaluate when backoff fires.
    if (state.backoffTimer || state.sending) {
      return
    }
    if (state.pendingErrorAt !== null || state.awaitingOutcome) {
      this.armSettle(ptyId, state)
    }
  }

  /** Any manual user keystroke cancels pending retries and starts a fresh 10-attempt budget. */
  observeUserInput(ptyId: string): void {
    this.forgetPty(ptyId)
  }

  forgetPty(ptyId: string): void {
    const state = this.states.get(ptyId)
    if (!state) {
      return
    }
    state.settleTimer?.cancel()
    state.backoffTimer?.cancel()
    this.states.delete(ptyId)
  }

  dispose(): void {
    for (const ptyId of this.states.keys()) {
      this.forgetPty(ptyId)
    }
  }

  private armSettle(ptyId: string, state: PtyRetryState): void {
    state.settleTimer?.cancel()
    state.settleTimer = this.deps.setTimer(() => {
      state.settleTimer = null
      this.onSettled(ptyId, state)
    }, SETTLE_DELAY_MS)
  }

  private onSettled(ptyId: string, state: PtyRetryState): void {
    if (this.states.get(ptyId) !== state) {
      return
    }
    if (!this.deps.isCursorPty(ptyId) || this.deps.getPtyGeneration(ptyId) !== state.generation) {
      this.forgetPty(ptyId)
      return
    }

    const screenLines = this.deps.readScreenLines(ptyId)
    if (screenLines === null) {
      return
    }
    const screenState = classifyCursorTerminalScreen(screenLines)
    if (screenState === null) {
      // cursor-agent is no longer on screen (e.g. exited back to shell).
      this.forgetPty(ptyId)
      return
    }
    if (screenState === 'blocked') {
      // Approval prompt needs the user; never inject continue over it.
      state.pendingErrorAt = null
      return
    }
    if (screenState === 'live') {
      // Next PTY chunk (when cursor-agent clears its spinner or finishes) will re-arm settle.
      return
    }

    // screenState === 'idle'
    const errorOnScreen = hasCursorRetriableErrorBeforePrompt(screenLines)
    if (state.pendingErrorAt !== null && errorOnScreen) {
      const lastUserInputAt = this.deps.readLastDrivingInputAt(ptyId)
      if (lastUserInputAt !== null && lastUserInputAt >= state.pendingErrorAt) {
        this.forgetPty(ptyId)
        return
      }
      if (state.attempts >= CURSOR_TERMINAL_AUTO_CONTINUE_MAX_ATTEMPTS) {
        state.exhausted = true
        state.pendingErrorAt = null
        state.awaitingOutcome = false
        this.deps.onExhausted?.(ptyId, state.attempts)
        return
      }
      const nextAttempt = state.attempts + 1
      const delayMs = cursorTerminalAutoContinueBackoffMs(nextAttempt)
      state.backoffTimer?.cancel()
      state.backoffTimer = this.deps.setTimer(() => {
        state.backoffTimer = null
        void this.dispatchContinue(ptyId, state)
      }, delayMs)
      return
    }

    if (state.awaitingOutcome && !errorOnScreen) {
      // Turn completed cleanly without a retriable error; reset the consecutive counter.
      this.forgetPty(ptyId)
      return
    }

    state.pendingErrorAt = null
    if (state.attempts === 0 && !state.awaitingOutcome) {
      this.forgetPty(ptyId)
    }
  }

  private async dispatchContinue(ptyId: string, state: PtyRetryState): Promise<void> {
    if (this.states.get(ptyId) !== state || state.sending || state.exhausted) {
      return
    }
    if (!this.deps.isCursorPty(ptyId) || this.deps.getPtyGeneration(ptyId) !== state.generation) {
      this.forgetPty(ptyId)
      return
    }
    const screenLines = this.deps.readScreenLines(ptyId)
    if (screenLines === null) {
      return
    }
    const screenState = classifyCursorTerminalScreen(screenLines)
    if (screenState !== 'idle' || !hasCursorRetriableErrorBeforePrompt(screenLines)) {
      return
    }
    const lastUserInputAt = this.deps.readLastDrivingInputAt(ptyId)
    if (
      state.pendingErrorAt !== null &&
      lastUserInputAt !== null &&
      lastUserInputAt >= state.pendingErrorAt
    ) {
      this.forgetPty(ptyId)
      return
    }
    if (state.attempts >= CURSOR_TERMINAL_AUTO_CONTINUE_MAX_ATTEMPTS) {
      state.exhausted = true
      state.pendingErrorAt = null
      state.awaitingOutcome = false
      this.deps.onExhausted?.(ptyId, state.attempts)
      return
    }
    const handle = this.deps.getTerminalHandle(ptyId)
    if (!handle) {
      return
    }

    state.attempts += 1
    state.pendingErrorAt = null
    state.sending = true
    try {
      await this.deps.sendContinuePrompt(handle, CURSOR_TERMINAL_AUTO_CONTINUE_MESSAGE)
      if (this.states.get(ptyId) === state) {
        state.awaitingOutcome = true
      }
    } catch (error) {
      this.deps.onSendError?.(ptyId, error)
    } finally {
      state.sending = false
      if (this.states.get(ptyId) === state) {
        if (state.pendingErrorAt !== null || state.awaitingOutcome) {
          this.armSettle(ptyId, state)
        }
      }
    }
  }
}
