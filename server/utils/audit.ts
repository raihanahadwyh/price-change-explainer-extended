// Audit trail (PR-4): who, what, when, old and new value, reason. Rows can only be added.
import type { H3Event } from 'h3'
import type { DB } from './db'
import { run } from './db'

export interface AuditEntry {
  action: string
  entity?: string
  entityId?: string | number
  oldValue?: unknown
  newValue?: unknown
  reason?: string
  userId?: number | null
  userEmail?: string | null
}

export function audit(db: DB, entry: AuditEntry, event?: H3Event) {
  const user = event?.context?.user as { id: number, email: string } | undefined
  run(db,
    `INSERT INTO audit_log (at, user_id, user_email, action, entity, entity_id, old_value, new_value, reason, request_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    new Date().toISOString(),
    entry.userId ?? user?.id ?? null,
    entry.userEmail ?? user?.email ?? null,
    entry.action,
    entry.entity ?? null,
    entry.entityId === undefined ? null : String(entry.entityId),
    entry.oldValue === undefined ? null : JSON.stringify(entry.oldValue),
    entry.newValue === undefined ? null : JSON.stringify(entry.newValue),
    entry.reason ?? null,
    (event?.context?.requestId as string) ?? null,
  )
}
