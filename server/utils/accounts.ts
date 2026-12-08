// Creating accounts (administrator page, first-run setup, demo accounts for the sample).
import { createError } from 'h3'
import type { H3Event } from 'h3'
import type { DB } from './db'
import { one, run, all } from './db'
import { audit } from './audit'
import { hashUserPassword, type Role } from './auth'

export async function createUser(db: DB, data: { email: string, name: string, role: Role, vendorId?: string | null, password: string, isDemo?: boolean }, createdBy: number | null, event?: H3Event) {
  if (one(db, 'SELECT id FROM users WHERE email = ?', data.email)) {
    throw createError({ statusCode: 409, statusMessage: 'An account with this email already exists.' })
  }
  if (data.role === 'supplier') {
    if (!data.vendorId || !one(db, 'SELECT id FROM vendors WHERE id = ?', data.vendorId)) {
      throw createError({ statusCode: 400, statusMessage: 'Choose the supplier this account belongs to.' })
    }
  }
  const hash = await hashUserPassword(data.password)
  const id = Number(run(db,
    `INSERT INTO users (email, name, role, vendor_id, password_hash, is_demo, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    data.email, data.name, data.role, data.role === 'supplier' ? data.vendorId : null, hash, data.isDemo ? 1 : 0, new Date().toISOString(), createdBy,
  ).lastInsertRowid)
  audit(db, { action: 'account created', entity: 'user', entityId: id, newValue: { email: data.email, role: data.role, vendorId: data.vendorId ?? null, demo: !!data.isDemo } }, event)
  return id
}

export const DEMO_PASSWORD = 'Demo-2026-sample'

/** Only when the user chooses the sample data: a few demonstration accounts with a stated password (SUBMISSION.md 3.6). */
export async function createDemoAccounts(db: DB, event?: H3Event) {
  const vendors = all<{ vendor_id: string, name: string, n: number }>(db,
    `SELECT p.vendor_id, v.name, count(DISTINCT p.material_id) AS n FROM sap_prices p JOIN vendors v ON v.id = p.vendor_id
      GROUP BY p.vendor_id ORDER BY n DESC, p.vendor_id LIMIT 3`)
  const created: { email: string, role: string, supplier?: string }[] = []
  for (const [i, v] of vendors.entries()) {
    const email = `supplier${i + 1}@demo.example`
    if (!one(db, 'SELECT id FROM users WHERE email = ?', email)) {
      await createUser(db, { email, name: `${v.name} (demo)`, role: 'supplier', vendorId: v.vendor_id, password: DEMO_PASSWORD, isDemo: true }, null, event)
      created.push({ email, role: 'supplier', supplier: v.name })
    }
  }
  for (const [email, name, role] of [['manager@demo.example', 'Item manager (demo)', 'item_manager'], ['procurement@demo.example', 'Procurement (demo)', 'procurement']] as const) {
    if (!one(db, 'SELECT id FROM users WHERE email = ?', email)) {
      await createUser(db, { email, name, role, password: DEMO_PASSWORD, isDemo: true }, null, event)
      created.push({ email, role })
    }
  }
  return created
}
