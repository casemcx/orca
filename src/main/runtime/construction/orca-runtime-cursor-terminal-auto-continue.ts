import { CursorTerminalAutoContinue } from '../terminal/input/cursor-terminal-auto-continue'
import {
  OrcaRuntimeWithTerminalWorkerRestartResume,
  unrefTimer
} from './orca-runtime-terminal-worker-restart-resume'

export abstract class OrcaRuntimeWithCursorTerminalAutoContinue extends OrcaRuntimeWithTerminalWorkerRestartResume {
  private readonly cursorTerminalAutoContinue = new CursorTerminalAutoContinue({
    isCursorPty: (ptyId) => {
      const pty = this.ptysById.get(ptyId)
      if (!pty || !pty.connected || this.isPtyStopRequested(ptyId)) {
        return false
      }
      return (
        pty.foregroundAgent === 'cursor' ||
        (pty.foregroundAgent === null && pty.launchAgent === 'cursor')
      )
    },
    getPtyGeneration: (ptyId) => this.getPtyLifecycleGeneration(ptyId),
    readScreenLines: (ptyId) => this.readLiveTerminalScreenLines(ptyId),
    getTerminalHandle: (ptyId) => {
      try {
        return this.getTerminalHandlesForPtyId(ptyId)[0] ?? null
      } catch {
        return null
      }
    },
    readLastDrivingInputAt: (ptyId) => this.terminalRunFacts.readLastDrivingInputAt(ptyId),
    sendContinuePrompt: async (handle, prompt) => {
      await this.sendTerminalAgentPrompt(handle, prompt, {
        inputKind: 'orchestration',
        composerReady: true
      })
    },
    now: Date.now,
    setTimer: unrefTimer,
    onExhausted: (ptyId, attempts) => {
      console.warn('[cursor-auto-continue] stopped after consecutive failures', { ptyId, attempts })
    },
    onSendError: (ptyId, error) => {
      console.warn('[cursor-auto-continue] continue prompt delivery failed', { ptyId, error })
    }
  })

  constructor(...args: ConstructorParameters<typeof OrcaRuntimeWithTerminalWorkerRestartResume>) {
    super(...args)
    this.terminalRunFacts.onInput((ptyId, _now, inputKind) => {
      if (inputKind === 'driving') {
        this.cursorTerminalAutoContinue.observeUserInput(ptyId)
      }
    })
  }

  override onPtyData(
    ptyId: string,
    data: string,
    at: number,
    sequenceChars?: number,
    transformed?: boolean
  ): number {
    const prevLinesTotal = this.ptysById.get(ptyId)?.tailLinesTotal ?? 0
    const seq = super.onPtyData(ptyId, data, at, sequenceChars, transformed)
    const pty = this.ptysById.get(ptyId)
    if (pty) {
      const addedCount = Math.max(0, pty.tailLinesTotal - prevLinesTotal)
      const newlyCompletedLines = addedCount > 0 ? pty.tailBuffer.slice(-addedCount) : []
      this.cursorTerminalAutoContinue.observeOutput(
        ptyId,
        data,
        newlyCompletedLines,
        pty.tailPartialLine,
        at
      )
    }
    return seq
  }

  protected override disposePtyTitleTracker(ptyId: string): void {
    this.cursorTerminalAutoContinue.forgetPty(ptyId)
    super.disposePtyTitleTracker(ptyId)
  }
}
