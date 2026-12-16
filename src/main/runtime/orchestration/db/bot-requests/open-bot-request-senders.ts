// Tracks which `from_handle` addresses currently hold unsettled outgoing bot requests in
// `open_bot_requests`, seeded at DB open and reconciled after outermost commits.
import { canonicalOrcaSessionId } from '../../addressing/session-lineage/canonical-orca-session-id'
import { isOrcaSessionId } from '../../../../../shared/agent-session/identity/orca-session-address'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../../shared/agent-session/identity/orca-session-address-prefix'
import type { OrchestrationDb } from '../orchestration-db'
import { orchestrationReader } from '../reader-worker/orchestration-reader-client'
import { readOpenBotRequestHandles } from './open-bot-request-handles-read'

const MAX_DELAY_MS = 1_000

export function sessionBotRequestHandles(sessionId: string): string[] {
  const root = isOrcaSessionId(sessionId) ? canonicalOrcaSessionId(sessionId) : sessionId
  return root === sessionId
    ? [`${ORCA_SESSION_ADDRESS_PREFIX}${sessionId}`]
    : [`${ORCA_SESSION_ADDRESS_PREFIX}${sessionId}`, `${ORCA_SESSION_ADDRESS_PREFIX}${root}`]
}

export class OpenBotRequestSenders {
  private readonly openHandles = new Set<string>()
  private readonly dirty = new Set<string>()
  private readonly listeners = new Set<(handles: readonly string[]) => void>()
  private microtask = false
  private timer: NodeJS.Timeout | undefined
  private delay = 0
  private inFlight: Promise<void> | null = null
  private closed = false

  constructor(private readonly db: OrchestrationDb) {
    db.onClose(() => this.dispose())
  }

  get size(): number {
    return this.openHandles.size
  }

  handles(): string[] {
    return [...this.openHandles]
  }

  /** Called during `installOpenBotRequestsSchema` from existing `open_bot_requests` rows. */
  seedHandle(fromHandle: string): void {
    if (!this.closed && fromHandle) {
      this.openHandles.add(fromHandle)
    }
  }

  /** O(1) check against the in-memory reconciled set. */
  hasSession(sessionId: string): boolean {
    for (const handle of sessionBotRequestHandles(sessionId)) {
      if (this.openHandles.has(handle)) {
        return true
      }
    }
    return false
  }

  watch(listener: (handles: readonly string[]) => void): () => void {
    this.listeners.add(listener)
    if (this.openHandles.size > 0) {
      try {
        listener([...this.openHandles])
      } catch (error) {
        console.warn('[orchestration] open bot request listener failed', error)
      }
    }
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Called by TEMP triggers on `main.open_bot_requests`; reconciled after the outermost commit. */
  touched(fromHandle: string): void {
    if (this.closed || !fromHandle) {
      return
    }
    this.dirty.add(fromHandle)
    this.schedule()
  }

  private dispose(): void {
    this.closed = true
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.dirty.clear()
    this.listeners.clear()
  }

  private schedule(): void {
    if (this.closed || this.microtask || this.timer !== undefined) {
      return
    }
    this.microtask = true
    queueMicrotask(() => {
      this.microtask = false
      this.flush()
    })
  }

  private readCommitted(handles: readonly string[]): Promise<string[]> {
    // Unbundled Vitest source runs lack out/main/orchestration-reader-entry.js on file-backed DBs.
    if (process.env.VITEST) {
      return Promise.resolve(readOpenBotRequestHandles(this.db, handles))
    }
    return orchestrationReader().read(this.db, 'openBotRequestHandles', { handles })
  }

  private flush(): void {
    if (this.closed || this.dirty.size === 0) {
      this.delay = 0
      return
    }
    if (this.inFlight) {
      return
    }
    let inTransaction: boolean
    try {
      inTransaction = this.db.db.isTransaction
    } catch {
      this.delay = 0
      this.dirty.clear()
      return
    }
    if (inTransaction) {
      this.delay = Math.min(MAX_DELAY_MS, Math.max(1, this.delay * 2))
      this.timer = setTimeout(() => {
        this.timer = undefined
        this.flush()
      }, this.delay)
      this.timer.unref?.()
      return
    }
    this.delay = 0
    const batch = [...this.dirty]
    this.dirty.clear()
    const run = this.readCommitted(batch)
      .then(
        (present) => {
          if (this.closed) {
            return
          }
          const presentSet = new Set(present)
          const changed: string[] = []
          for (const handle of batch) {
            // Skip handles dirtied again while the read ran; the next flush reconciles them.
            if (this.dirty.has(handle)) {
              continue
            }
            const wasOpen = this.openHandles.has(handle)
            const isOpen = presentSet.has(handle)
            if (isOpen && !wasOpen) {
              this.openHandles.add(handle)
              changed.push(handle)
            } else if (!isOpen && wasOpen) {
              this.openHandles.delete(handle)
              changed.push(handle)
            }
          }
          if (changed.length > 0) {
            this.notify(changed)
          }
        },
        (error: unknown) => {
          if (!this.closed) {
            console.warn('[orchestration] open bot request read failed', error)
          }
        }
      )
      .finally(() => {
        this.inFlight = null
        if (!this.closed && this.dirty.size > 0) {
          this.schedule()
        }
      })
    this.inFlight = run
  }

  private notify(handles: readonly string[]): void {
    for (const listener of this.listeners) {
      try {
        listener(handles)
      } catch (error) {
        console.warn('[orchestration] open bot request listener failed', error)
      }
    }
  }
}
