import { hasCursorRetriableErrorInTextTail } from '../../../cursor/cursor-retriable-error'
import {
  readAgentSessionFailureFact,
  type AgentSessionFailureFact
} from '../../../../shared/agent-session/failures/agent-session-failure'
import { agentSessionFailureDetailText } from '../../../../shared/agent-session/failures/agent-session-failure-quoted-detail'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'

export function isNonRetriableCursorFailureKind(
  failure: AgentSessionFailureFact | undefined
): boolean {
  return failure?.kind === 'usageLimitReached' || failure?.kind === 'notSignedIn'
}

export function failureHasCursorRetriableError(
  failure: AgentSessionFailureFact | undefined
): boolean {
  if (!failure || isNonRetriableCursorFailureKind(failure)) {
    return false
  }
  const detail = agentSessionFailureDetailText(failure)
  return detail !== undefined && hasCursorRetriableErrorInTextTail(detail)
}

/** True when a completed Cursor native-chat turn ended in a retriable transport error. */
export function hasCursorRetriableErrorInTurn(args: {
  failure?: AgentSessionFailureFact
  items: readonly AgentJournalRenderItem[]
  turnId: string
  turnItemId?: string | null
}): boolean {
  if (isNonRetriableCursorFailureKind(args.failure)) {
    return false
  }
  if (failureHasCursorRetriableError(args.failure)) {
    return true
  }
  let resolvedTurnItemId = args.turnItemId ?? null
  if (resolvedTurnItemId === null) {
    for (let i = args.items.length - 1; i >= 0; i -= 1) {
      const item = args.items[i]!
      if (
        isRootAgentJournalItem(item) &&
        item.body.kind === 'turn' &&
        item.body.turnId === args.turnId
      ) {
        resolvedTurnItemId = item.itemId
        break
      }
    }
  }
  for (let i = args.items.length - 1; i >= 0; i -= 1) {
    const item = args.items[i]!
    if (!isRootAgentJournalItem(item)) {
      continue
    }
    if (
      item.turnScope?.kind === 'turn' &&
      resolvedTurnItemId !== null &&
      item.turnScope.turnItemId !== resolvedTurnItemId
    ) {
      break
    }
    const { body } = item
    if (body.kind === 'turn') {
      continue
    }
    if (body.kind === 'approval' || body.kind === 'question') {
      return false
    }
    if (body.kind === 'message') {
      if (body.role === 'user') {
        break
      }
      if (body.role !== 'assistant') {
        continue
      }
      const text = body.blocks
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('\n')
      if (text.trim().length === 0) {
        continue
      }
      return hasCursorRetriableErrorInTextTail(text)
    }
    if (body.kind === 'status') {
      const statusFailure = readAgentSessionFailureFact(body.failure)
      if (isNonRetriableCursorFailureKind(statusFailure)) {
        return false
      }
      if (
        failureHasCursorRetriableError(statusFailure) ||
        hasCursorRetriableErrorInTextTail(body.text)
      ) {
        return true
      }
    }
  }
  return false
}
