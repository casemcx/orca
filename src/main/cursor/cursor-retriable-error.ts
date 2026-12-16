import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE } from '../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'

export const CURSOR_AUTO_CONTINUE_MAX_ATTEMPTS = 10
export const CURSOR_AUTO_CONTINUE_MESSAGE = NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE

const INITIAL_BACKOFF_MS = 2_000
const MAX_BACKOFF_MS = 15_000
const DEFAULT_TAIL_NON_EMPTY_LINES = 6

// Anchor to line start (allowing status glyphs) so source code or diff lines mentioning RetriableError do not trigger.
const CURSOR_RETRIABLE_ERROR_LINE_RE =
  /^\s*(?:[✗✖×✕⚠•▸►●]\s*)?(?:Error:\s*RetriableError:|RetriableError:\s*\[|(?:Error:\s*)?(?:\[[^\]]+\]\s*)?(?:HTTP\/2 keepalive ping timed out\b|bidi_append_deadline_exceeded\b))/i

const CODE_FENCE_RE = /^\s*(?:`{3,}|~{3,})/

export function isCursorRetriableErrorLine(line: string): boolean {
  return CURSOR_RETRIABLE_ERROR_LINE_RE.test(line)
}

/** True when trailing non-empty lines outside fenced code blocks contain a Cursor retriable transport error. */
export function hasCursorRetriableErrorInTextTail(
  text: string,
  maxNonEmptyLines = DEFAULT_TAIL_NON_EMPTY_LINES
): boolean {
  const lines = text.split(/\r?\n/)
  const outsideFence: string[] = []
  let inCodeFence = false
  for (const line of lines) {
    if (CODE_FENCE_RE.test(line)) {
      inCodeFence = !inCodeFence
      continue
    }
    if (!inCodeFence && line.trim().length > 0) {
      outsideFence.push(line)
    }
  }
  const start = Math.max(0, outsideFence.length - maxNonEmptyLines)
  for (let i = outsideFence.length - 1; i >= start; i -= 1) {
    if (isCursorRetriableErrorLine(outsideFence[i]!)) {
      return true
    }
  }
  return false
}

export function cursorAutoContinueBackoffMs(attempt: number): number {
  const step = Math.max(1, Math.trunc(attempt))
  return Math.min(INITIAL_BACKOFF_MS * 2 ** (step - 1), MAX_BACKOFF_MS)
}
