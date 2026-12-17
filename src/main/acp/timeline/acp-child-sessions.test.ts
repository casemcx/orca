import { describe, expect, it } from 'vitest'
import { AGENT_CHILD_WORK_LAST_MESSAGE_MAX_LENGTH } from '../../../shared/agent-status/child-work/agent-status-child-work'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { GROK_ACP_DIALECT } from '../acp-dialects/grok-dialect'
import { OPENCODE_ACP_DIALECT } from '../acp-dialects/opencode-dialect'
import { AcpTimelineTranslator } from './acp-timeline-translator'

const child = { rootSessionId: 'root', childSessionId: 'child', parentSessionId: 'root' }

describe('OpenCode child sessions', () => {
  it('ends a failed child with its error as the last message', () => {
    const lane = new AcpTimelineTranslator({ sessionId: 'root', dialect: OPENCODE_ACP_DIALECT })
    lane.openPrompt('prompt-1', 1)
    const report = (params: Record<string, unknown>, at: number): void => {
      lane.notification('opencode/session/child_update', { ...child, ...params }, at)
    }
    report({ type: 'status', status: 'created' }, 2)
    report({ type: 'status', status: 'running' }, 3)
    report(
      {
        type: 'status',
        status: 'failed',
        error: {
          type: 'provider.rate-limit',
          message: 'Rate limit reached;\ntry again.',
          status: 429
        }
      },
      4
    )
    expect(lane.subagents.drainEvidence().filter((e) => e.type === 'ended')).toEqual([
      expect.objectContaining({ outcome: 'failed', lastMessage: 'Rate limit reached; try again.' })
    ])
  })

  // Recorded in opencode-v2-subagent-rerun.jsonl: OpenCode reruns one child session under the same id.
  it("ends each run with that run's own reply, never an earlier run's", () => {
    const lane = new AcpTimelineTranslator({ sessionId: 'root', dialect: OPENCODE_ACP_DIALECT })
    lane.openPrompt('prompt-1', 1)
    const report = (params: Record<string, unknown>, at: number): void => {
      lane.notification('opencode/session/child_update', { ...child, ...params }, at)
    }
    const says = (messageId: string, text: string, at: number): void => {
      report(
        {
          type: 'update',
          update: {
            sessionUpdate: 'agent_message_chunk',
            messageId,
            content: { type: 'text', text }
          }
        },
        at
      )
    }
    const tool = (toolCallId: string, at: number): void => {
      report(
        {
          type: 'update',
          update: { sessionUpdate: 'tool_call', toolCallId, title: 'sleep', status: 'pending' }
        },
        at
      )
    }
    report({ type: 'status', status: 'created' }, 2)
    report({ type: 'status', status: 'running' }, 3)
    says('msg-1', 'Checking first.', 4)
    tool('call-1', 5)
    says('msg-2', 'FIR', 6)
    says('msg-2', 'ST', 7)
    report({ type: 'status', status: 'completed' }, 8)
    report({ type: 'status', status: 'running' }, 9)
    says('msg-3', 'Looking again.', 10)
    tool('call-2', 11)
    report({ type: 'status', status: 'completed' }, 12)
    report({ type: 'status', status: 'running' }, 13)
    // One OpenCode message can continue after a tool call; its row holds both parts.
    says('msg-4', 'Checking. ', 14)
    tool('call-3', 15)
    says('msg-4', 'THIRD', 16)
    report({ type: 'status', status: 'completed' }, 17)

    const evidence = lane.subagents.drainEvidence()
    const ended = evidence.flatMap((edge) => (edge.type === 'ended' ? [edge] : []))
    expect(ended.map(({ outcome, lastMessage }) => ({ outcome, lastMessage }))).toEqual([
      { outcome: 'succeeded', lastMessage: 'FIRST' },
      { outcome: 'succeeded', lastMessage: undefined },
      { outcome: 'succeeded', lastMessage: 'Checking. THIRD' }
    ])
    // The host keys a saved reply by run, so each run needs its own handle.
    const runs = ended.map((edge) => edge.handle.runId)
    expect(new Set(runs).size).toBe(3)
    expect(runs).not.toContain(undefined)

    // A reattached lane that sees no start must not claim a new run for a child that already ended.
    const reattached = new AcpTimelineTranslator({
      sessionId: 'root',
      dialect: OPENCODE_ACP_DIALECT
    })
    reattached.openPrompt('prompt-2', 20)
    reattached.notification(
      'opencode/session/child_update',
      {
        ...child,
        type: 'update',
        update: { sessionUpdate: 'tool_call', toolCallId: 'late', title: 'x' }
      },
      21
    )
    const late = reattached.subagents.drainEvidence()
    expect(late.map((edge) => (edge.type === 'live' ? edge.child.handle.runId : 'other'))).toEqual([
      undefined
    ])
  })

  it('caps a streamed reply without splitting an emoji or refilling past it', () => {
    const lane = new AcpTimelineTranslator({ sessionId: 'root', dialect: OPENCODE_ACP_DIALECT })
    lane.openPrompt('prompt-1', 1)
    const report = (params: Record<string, unknown>, at: number): void => {
      lane.notification('opencode/session/child_update', { ...child, ...params }, at)
    }
    const says = (text: string, at: number): void => {
      report(
        {
          type: 'update',
          update: {
            sessionUpdate: 'agent_message_chunk',
            messageId: 'msg-1',
            content: { type: 'text', text }
          }
        },
        at
      )
    }
    const kept = 'a'.repeat(AGENT_CHILD_WORK_LAST_MESSAGE_MAX_LENGTH - 1)
    report({ type: 'status', status: 'created' }, 2)
    report({ type: 'status', status: 'running' }, 3)
    says(kept, 4)
    says('\u{1F600}', 5)
    says('Z tail', 6)
    report({ type: 'status', status: 'completed' }, 7)

    const ended = lane.subagents.drainEvidence().flatMap((e) => (e.type === 'ended' ? [e] : []))
    expect(ended.map(({ lastMessage }) => lastMessage)).toEqual([kept])
  })
})

describe('Grok child sessions', () => {
  it("publishes a child session's own calls and messages under the child and closes its text there", () => {
    const lane = new AcpTimelineTranslator({ sessionId: 'root', dialect: GROK_ACP_DIALECT })
    lane.notification(
      '_x.ai/session_notification',
      {
        sessionId: 'root',
        update: {
          sessionUpdate: 'subagent_spawned',
          subagent_id: 'subagent-1',
          parent_prompt_id: 'prompt-1',
          description: 'Check notes'
        }
      },
      1
    )
    const call = lane.notification(
      'session/update',
      {
        sessionId: 'subagent-1',
        update: {
          sessionUpdate: 'tool_call',
          toolCallId: 'call-1',
          title: 'list_dir',
          status: 'pending'
        }
      },
      2
    )
    const message = lane.notification(
      'session/update',
      {
        sessionId: 'subagent-1',
        update: {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'Checking' }
        }
      },
      3
    )
    const ending = lane.notification(
      '_x.ai/session_notification',
      {
        sessionId: 'subagent-1',
        update: {
          sessionUpdate: 'turn_completed',
          prompt_id: 'child-prompt-1',
          stop_reason: 'end_turn'
        }
      },
      4
    )
    const finished = lane.notification(
      '_x.ai/session_notification',
      {
        sessionId: 'root',
        update: {
          sessionUpdate: 'subagent_finished',
          subagent_id: 'subagent-1',
          status: 'completed',
          output: 'Checking'
        }
      },
      5
    )
    const placement = { thread: 'subagent-1', scope: AGENT_JOURNAL_THREAD_SCOPE }
    const producer = { agentId: 'subagent-1', producerKind: 'agent' }

    expect(call).toContainEqual(
      expect.objectContaining({
        type: 'item.open',
        body: expect.objectContaining({ kind: 'tool-call', callId: 'call-1' }),
        join: placement,
        producer
      })
    )
    expect(message).toContainEqual(
      expect.objectContaining({ type: 'text.delta', text: 'Checking', join: placement, producer })
    )
    expect(ending).toContainEqual(
      expect.objectContaining({
        type: 'text.close',
        item: { stream: 'subagent-1:agent_message_chunk' },
        join: placement
      })
    )
    expect(
      finished.some(
        (event) => event.type === 'item.update' && event.item.startsWith('subagent-result:')
      )
    ).toBe(false)
    expect(lane.subagents.drainEvidence().findLast((edge) => edge.type === 'ended')).toMatchObject({
      outcome: 'succeeded',
      lastMessage: 'Checking'
    })
  })
})
