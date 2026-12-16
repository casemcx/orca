// @orca-isolated-worker -- Owns the temporary SQL worker bundle via createQueuedMessageTestRig.
import { afterEach, describe, expect, it } from 'vitest'
import { formatOrcaSessionAddress } from '../../../../../shared/agent-session/identity/orca-session-address'
import { testOrcaSessionId } from '../../../../../shared/agent-session/identity/orca-session-address-test-fixture'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { AGENT_STATUS_STALE_AFTER_MS } from '../../../../../shared/agent-status/contracts/agent-status-freshness'
import { resolveAgentRowState } from '../../../../../shared/agent-status/presentation/agent-row-decay-state'
import { agentRowDisplayDotState } from '../../../../../shared/agent-row-dot-state'
import { agentListStatusNeedsYou } from '../../../../../shared/agent-status/presentation/agent-list-status'
import { AgentHookServer } from '../../../../agent-hooks/server/agent-hook-server'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../../../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../../../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import { OrchestrationDb } from '../orchestration-db'

const SESSION_ID = testOrcaSessionId('00000000-0000-4000-8000-00000000c4a7')

let rig: QueuedMessageTestRig | undefined
let orchDb: OrchestrationDb | undefined

afterEach(async () => {
  orchDb?.close()
  orchDb = undefined
  await rig?.dispose()
  rig = undefined
})

describe('open bot request sender status', () => {
  it('folds open question/handoff bot requests into awaiting-reply without Needs You, survives idle eviction, and clears on passive outcome', async () => {
    const db = new OrchestrationDb(':memory:')
    orchDb = db
    const server = new AgentHookServer()
    const current = await createQueuedMessageTestRig({
      sessionId: SESSION_ID,
      hostDeps: {
        awaitsBotReply: (id) => db.openBotRequests.hasSession(id),
        statusSink: {
          publish: (summary, subject) => server.ingestStructuredStatus(summary, subject),
          forget: (subject) => server.dropStructuredStatus(subject)
        }
      }
    })
    rig = current
    db.openBotRequests.watch((handles) => current.host.publishBotReplyWait(handles))

    const paneKey = chatPaneKey(SESSION_ID)
    const row = () => server.getStatusSnapshotForPane(paneKey)[0]

    // Start a real turn and settle it cleanly -> row becomes `done`.
    const sendId = await current.workingSend()
    expect(row()?.state).toBe('working')
    expect(row()?.workingMode).toBeUndefined()
    await current.settleAccepted(sendId, 'turn-1')
    await eventually(() => expect(row()?.state).toBe('done'))

    // `--type status` never enters `open_bot_requests` and never waits.
    const statusMail = db.admitBotRequest({
      rootKey: 'root-status',
      fromBotId: null,
      toBotId: 'bot-carrbon',
      purpose: 'status',
      depth: 1,
      record: '{}',
      message: {
        from: formatOrcaSessionAddress(SESSION_ID),
        to: 'bot:bot-carrbon',
        type: 'status',
        subject: 'FYI',
        body: 'Just status'
      }
    })
    expect(statusMail.kind).toBe('sent')
    await Promise.resolve()
    expect(db.openBotRequests.hasSession(SESSION_ID)).toBe(false)
    expect(row()?.state).toBe('done')

    // Rolled-back transaction must not poison OpenBotRequestSenders.
    db.db.exec('BEGIN IMMEDIATE')
    db.admitBotRequest({
      rootKey: 'root-rolled-back',
      fromBotId: null,
      toBotId: 'bot-carrbon',
      purpose: 'question',
      depth: 1,
      record: '{}',
      message: {
        from: formatOrcaSessionAddress(SESSION_ID),
        to: 'bot:bot-carrbon',
        type: 'question',
        subject: 'Aborted',
        body: 'Will roll back'
      }
    })
    db.db.exec('ROLLBACK')
    await Promise.resolve()
    expect(db.openBotRequests.hasSession(SESSION_ID)).toBe(false)
    expect(row()?.state).toBe('done')

    // Real outgoing handoff transitions idle chat to `awaiting-reply` (never Needs You), and stays fresh past 30m.
    const handoff = db.admitBotRequest({
      rootKey: 'root-handoff',
      fromBotId: null,
      toBotId: 'bot-carrbon',
      purpose: 'handoff',
      depth: 1,
      record: JSON.stringify({ group: { id: 'grp-1' }, purpose: 'handoff' }),
      message: {
        from: formatOrcaSessionAddress(SESSION_ID),
        to: 'bot:bot-carrbon',
        type: 'handoff',
        subject: 'Handle task',
        body: 'Take over'
      }
    })
    expect(handoff.kind).toBe('sent')
    if (handoff.kind !== 'sent') {
      throw new Error('expected sent handoff')
    }
    await eventually(() =>
      expect(row()).toMatchObject({
        state: 'working',
        workingMode: 'awaiting-reply',
        mainAgent: { state: 'done' }
      })
    )
    expect(current.host.readStatusSummary(SESSION_ID)?.awaitsBotReply).toBe(true)

    const waitingRow = row()!
    const decayedAfter2Hours = resolveAgentRowState(
      { ...waitingRow, updatedAt: waitingRow.receivedAt },
      waitingRow.receivedAt + AGENT_STATUS_STALE_AFTER_MS * 4,
      false
    )
    const dot = agentRowDisplayDotState({ state: decayedAfter2Hours, entry: waitingRow })
    expect(dot).toBe('awaiting-reply')
    expect(agentListStatusNeedsYou(dot)).toBe(false)

    // Foreground turn work outranks `awaiting-reply`, then returns to `awaiting-reply` while still unsettled.
    const secondSendId = await current.workingSend()
    await eventually(() => {
      expect(row()?.state).toBe('working')
      expect(row()?.workingMode).toBeUndefined()
    })
    await current.settleAccepted(secondSendId, 'turn-2')
    await eventually(() => expect(row()?.workingMode).toBe('awaiting-reply'))

    // Release idle session (evicting provider child while tab stays open), then passively settle handoff.
    await current.host.releaseIdleSession(SESSION_ID, true)
    expect(db.recordBotRequestOutcome(handoff.message.id, 'unanswered')).toBe(true)

    await eventually(() => {
      expect(db.openBotRequests.hasSession(SESSION_ID)).toBe(false)
      expect(current.host.readStatusSummary(SESSION_ID)?.awaitsBotReply).toBeUndefined()
      expect(row()).toMatchObject({
        state: 'done',
        mainAgent: { state: 'done' }
      })
      expect(row()?.workingMode).toBeUndefined()
    })
  })
})
