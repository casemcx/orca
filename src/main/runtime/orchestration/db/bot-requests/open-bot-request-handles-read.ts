// Electron-free: runs on the orchestration reader thread (or in place for in-memory test DBs).
import type { OrchestrationDbConnection } from '../orchestration-db'

/** Distinct `from_handle` values currently present in `open_bot_requests` (all, or filtered by `handles`). */
export function readOpenBotRequestHandles(
  connection: OrchestrationDbConnection,
  handles?: readonly string[]
): string[] {
  if (handles !== undefined && handles.length === 0) {
    return []
  }
  const rows =
    handles === undefined
      ? connection.db.prepare('SELECT DISTINCT from_handle FROM open_bot_requests').all()
      : connection.db
          .prepare(
            'SELECT DISTINCT from_handle FROM open_bot_requests WHERE from_handle IN (SELECT value FROM json_each(?))'
          )
          .all(JSON.stringify(handles))
  return rows.flatMap((row) =>
    typeof row === 'object' &&
    row !== null &&
    'from_handle' in row &&
    typeof row.from_handle === 'string'
      ? [row.from_handle]
      : []
  )
}
