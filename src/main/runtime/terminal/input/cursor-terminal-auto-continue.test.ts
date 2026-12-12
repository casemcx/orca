import { describe, expect, it } from 'vitest'
import {
  CursorTerminalAutoContinue,
  hasCursorRetriableErrorBeforePrompt,
  isCursorRetriableErrorLine
} from './cursor-terminal-auto-continue'

const KEEPALIVE_ERROR =
  'Error: RetriableError: [internal] HTTP/2 keepalive ping timed out after 5000ms'

function idleCursorScreen(bodyLines: string[]): string[] {
  return [
    '  Cursor Agent',
    '  v2026.08.11-e8db854',
    '',
    ...bodyLines,
    '',
    '  → Add a follow-up',
    '',
    '  Auto · 6.3%'
  ]
}

function createHarness() {
  let nowMs = 1_000
  let nextTimerId = 1
  const timers = new Map<number, { runAt: number; run: () => void }>()
  let isCursor = true
  let generation = 1
  let screenLines: string[] | null = idleCursorScreen([`  ${KEEPALIVE_ERROR}`])
  let lastDrivingInputAt: number | null = null
  const sent: { handle: string; prompt: string }[] = []
  const exhausted: { ptyId: string; attempts: number }[] = []

  const controller = new CursorTerminalAutoContinue({
    isCursorPty: () => isCursor,
    getPtyGeneration: () => generation,
    readScreenLines: () => screenLines,
    getTerminalHandle: () => 'term-1',
    readLastDrivingInputAt: () => lastDrivingInputAt,
    sendContinuePrompt: async (handle, prompt) => {
      sent.push({ handle, prompt })
    },
    now: () => nowMs,
    setTimer: (run, delayMs) => {
      const id = nextTimerId++
      timers.set(id, { runAt: nowMs + delayMs, run })
      return {
        cancel: () => {
          timers.delete(id)
        }
      }
    },
    onExhausted: (ptyId, attempts) => {
      exhausted.push({ ptyId, attempts })
    }
  })

  const advanceBy = async (ms: number): Promise<void> => {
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
      await Promise.resolve()
    }
  }

  return {
    controller,
    sent,
    exhausted,
    advanceBy,
    pendingTimerCount: () => timers.size,
    now: () => nowMs,
    setCursor: (value: boolean) => {
      isCursor = value
    },
    setGeneration: (value: number) => {
      generation = value
    },
    setScreen: (lines: string[] | null) => {
      screenLines = lines
    },
    setLastDrivingInputAt: (value: number | null) => {
      lastDrivingInputAt = value
    },
    emitError: (line = KEEPALIVE_ERROR) => {
      controller.observeOutput('pty-1', `${line}\n`, [line], '', nowMs)
    }
  }
}

describe('cursor terminal auto-continue', () => {
  it('recognizes retriable transport error lines without matching source code or diffs', () => {
    expect(isCursorRetriableErrorLine(KEEPALIVE_ERROR)).toBe(true)
    expect(isCursorRetriableErrorLine('  ✗ Error: RetriableError: [unavailable] stream lost')).toBe(
      true
    )
    expect(
      isCursorRetriableErrorLine('  [internal] HTTP/2 keepalive ping timed out after 5000ms')
    ).toBe(true)
    expect(isCursorRetriableErrorLine("  const msg = 'Error: RetriableError: [internal]'")).toBe(
      false
    )
    expect(isCursorRetriableErrorLine(`- ${KEEPALIVE_ERROR}`)).toBe(false)
    expect(isCursorRetriableErrorLine(`+ ${KEEPALIVE_ERROR}`)).toBe(false)
  })

  it('checks only the tail directly above the cursor-agent composer prompt', () => {
    expect(hasCursorRetriableErrorBeforePrompt(idleCursorScreen([`  ${KEEPALIVE_ERROR}`]))).toBe(
      true
    )
    expect(
      hasCursorRetriableErrorBeforePrompt(
        idleCursorScreen([
          `  ${KEEPALIVE_ERROR}`,
          '  line 1',
          '  line 2',
          '  line 3',
          '  line 4',
          '  line 5',
          '  line 6'
        ])
      )
    ).toBe(false)
  })

  it('retries up to 10 consecutive disconnects and stops on the 11th failure', async () => {
    const h = createHarness()

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      h.emitError()
      await h.advanceBy(20_000)
      expect(h.sent).toHaveLength(attempt)
      expect(h.sent.at(-1)).toEqual({
        handle: 'term-1',
        prompt:
          'Continue where you left off. Retry with the same models you were using, including for subagents.'
      })
    }

    // 11th failure hits the 10-attempt ceiling and cancels auto-continue.
    h.emitError()
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(10)
    expect(h.exhausted).toEqual([{ ptyId: 'pty-1', attempts: 10 }])

    // Manual user input resets the budget for future disconnects.
    h.controller.observeUserInput('pty-1')
    h.emitError()
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(11)
  })

  it('resets the consecutive counter after a retry completes cleanly', async () => {
    const h = createHarness()

    for (let i = 0; i < 6; i += 1) {
      h.emitError()
      await h.advanceBy(20_000)
    }
    expect(h.sent).toHaveLength(6)

    // Turn finishes cleanly without the error line above the prompt.
    h.setScreen(idleCursorScreen(['  Done updating the files.']))
    h.controller.observeOutput(
      'pty-1',
      'Done updating the files.\n',
      ['Done updating the files.'],
      '',
      h.now()
    )
    await h.advanceBy(2_000)

    // A later failure sequence gets a full fresh 10-attempt budget.
    h.setScreen(idleCursorScreen([`  ${KEEPALIVE_ERROR}`]))
    for (let i = 0; i < 10; i += 1) {
      h.emitError()
      await h.advanceBy(20_000)
    }
    expect(h.sent).toHaveLength(16)
    expect(h.exhausted).toHaveLength(0)
  })

  it('cancels a pending retry when the user types or an approval prompt appears', async () => {
    const h = createHarness()
    h.emitError()
    await h.advanceBy(1_500)
    h.controller.observeUserInput('pty-1')
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(0)

    // Approval prompt blocks injection even when an error line is above it.
    h.setScreen([
      '  Cursor Agent',
      `  ${KEEPALIVE_ERROR}`,
      '  Run this command?',
      '  Run (once) (y)',
      '  Skip & tell the agent (n)'
    ])
    h.emitError()
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(0)

    // Busy screen (braille spinner or ctrl+c to stop) must not inject.
    h.setScreen([
      `  ${KEEPALIVE_ERROR}`,
      ' ⠘⠆ Running  53 tokens',
      '  → Add a follow-up                         ctrl+c to stop'
    ])
    h.emitError()
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(0)

    // Scrolled long session (startup banner scrolled off) still triggers once idle.
    h.setScreen([`  ${KEEPALIVE_ERROR}`, '', '  → Add a follow-up', '', '  Auto · 6.3%'])
    h.emitError()
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(1)

    // Non-cursor PTYs never auto-continue.
    h.setCursor(false)
    h.setScreen(idleCursorScreen([`  ${KEEPALIVE_ERROR}`]))
    h.emitError()
    await h.advanceBy(20_000)
    expect(h.sent).toHaveLength(1)
    expect(h.pendingTimerCount()).toBe(0)
  })
})
