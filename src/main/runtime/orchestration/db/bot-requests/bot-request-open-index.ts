// Indexed side table of unsettled outgoing bot questions/handoffs so handover checks never scan message history.
import type Database from '../../../../sqlite/sync-database'

const OPEN_PURPOSES = "('question', 'handoff')"
const OPEN_BOT_REQUEST_NOTICE_FN = 'orca_open_bot_request_changed'
const TEMP_NOTICE_TRIGGERS_SQL = `
  SELECT ${OPEN_BOT_REQUEST_NOTICE_FN}('seed', from_handle) FROM main.open_bot_requests;
  CREATE TEMP TRIGGER IF NOT EXISTS orca_open_bot_requests_ins_notice
  AFTER INSERT ON main.open_bot_requests
  BEGIN SELECT ${OPEN_BOT_REQUEST_NOTICE_FN}('ins', NEW.from_handle); END;
  CREATE TEMP TRIGGER IF NOT EXISTS orca_open_bot_requests_del_notice
  AFTER DELETE ON main.open_bot_requests
  BEGIN SELECT ${OPEN_BOT_REQUEST_NOTICE_FN}('del', OLD.from_handle); END;
`
const TRIGGERS_SQL = `
  CREATE INDEX IF NOT EXISTS idx_open_bot_requests_msg ON open_bot_requests(message_id);
  CREATE TRIGGER IF NOT EXISTS trg_open_bot_requests_req_ins AFTER INSERT ON bot_requests
  WHEN NEW.purpose IN ${OPEN_PURPOSES} AND NOT EXISTS (SELECT 1 FROM bot_request_outcomes WHERE message_id = NEW.message_id)
  BEGIN INSERT OR IGNORE INTO open_bot_requests(from_handle, message_id) SELECT m.from_handle, NEW.message_id FROM messages AS m WHERE m.id = NEW.message_id; END;
  CREATE TRIGGER IF NOT EXISTS trg_open_bot_requests_msg_ins AFTER INSERT ON messages
  WHEN NEW.type IN ${OPEN_PURPOSES} AND EXISTS (SELECT 1 FROM bot_requests WHERE message_id = NEW.id AND purpose IN ${OPEN_PURPOSES}) AND NOT EXISTS (SELECT 1 FROM bot_request_outcomes WHERE message_id = NEW.id)
  BEGIN INSERT OR IGNORE INTO open_bot_requests(from_handle, message_id) VALUES (NEW.from_handle, NEW.id); END;
  CREATE TRIGGER IF NOT EXISTS trg_open_bot_requests_outcome_ins AFTER INSERT ON bot_request_outcomes
  BEGIN DELETE FROM open_bot_requests WHERE message_id = NEW.message_id; END;
  CREATE TRIGGER IF NOT EXISTS trg_open_bot_requests_req_del AFTER DELETE ON bot_requests
  BEGIN DELETE FROM open_bot_requests WHERE message_id = OLD.message_id; END;
  CREATE TRIGGER IF NOT EXISTS trg_open_bot_requests_msg_del AFTER DELETE ON messages
  BEGIN DELETE FROM open_bot_requests WHERE message_id = OLD.id; END;
`

/** Installs and backfills `open_bot_requests` once after migrations (never scans `messages` or repeats on reopen). */
export function installOpenBotRequestsSchema(
  db: Database.Database,
  onEvent?: (kind: 'seed' | 'ins' | 'del', fromHandle: string) => void
): void {
  const tempTriggersSql = onEvent ? TEMP_NOTICE_TRIGGERS_SQL : ''
  if (onEvent) {
    db.function(OPEN_BOT_REQUEST_NOTICE_FN, (kind: unknown, fromHandle: unknown) => {
      if ((kind === 'seed' || kind === 'ins' || kind === 'del') && typeof fromHandle === 'string') {
        try {
          onEvent(kind, fromHandle)
        } catch (error) {
          console.warn('[orchestration] open bot request notice failed', error)
        }
      }
      return null
    })
  }
  const rows = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE name IN ('open_bot_requests', 'trg_open_bot_requests_msg_ins')"
    )
    .all()
  const exists = rows.some((row) => row.name === 'open_bot_requests')
  const stale = rows.some(
    (row) =>
      row.name === 'trg_open_bot_requests_msg_ins' &&
      typeof row.sql === 'string' &&
      row.sql.includes('bot_requests_before_status')
  )
  const repair = stale ? 'DROP TRIGGER IF EXISTS trg_open_bot_requests_msg_ins;\n' : ''
  if (!exists) {
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS open_bot_requests (from_handle TEXT NOT NULL, message_id TEXT NOT NULL, PRIMARY KEY (from_handle, message_id)) WITHOUT ROWID;
        INSERT OR IGNORE INTO open_bot_requests(from_handle, message_id) SELECT m.from_handle, br.message_id FROM bot_requests AS br JOIN messages AS m ON m.id = br.message_id WHERE br.purpose IN ${OPEN_PURPOSES} AND NOT EXISTS (SELECT 1 FROM bot_request_outcomes AS o WHERE o.message_id = br.message_id);
        ${repair}${TRIGGERS_SQL}${tempTriggersSql}
      `)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return
  }
  db.exec(`${repair}${TRIGGERS_SQL}${tempTriggersSql}`)
}
