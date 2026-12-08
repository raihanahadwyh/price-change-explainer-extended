// Accounts and access control (PR-6, PR-7).
// Every server route calls requireUser(); the user is read from the database on each request,
// so a disabled account or a changed role takes effect immediately.
import { createError } from 'h3'
import type { H3Event } from 'h3'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import type { DB } from './db'
import { one, all } from './db'
import { getSetting } from './settings'

export const ROLES = ['supplier', 'item_manager', 'procurement', 'admin'] as const
export type Role = typeof ROLES[number]

export interface User {
  id: number
  email: string
  name: string
  role: Role
  vendor_id: string | null
  active: number
  failed_logins: number
  locked_until: string | null
  is_demo: number
}

export const MAX_FAILED_LOGINS = 5
export const LOCK_MINUTES = 15

export const passwordSchema = z.string()
  .min(10, 'The password must have at least 10 characters.')
  .max(200)
  .refine(p => /[A-Za-z]/.test(p) && /\d/.test(p), 'The password must contain letters and numbers.')

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(200)

export async function hashUserPassword(password: string) {
  return bcrypt.hash(password, 12)
}

export async function checkPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash)
}

export function publicUser(u: User) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, vendorId: u.vendor_id, isDemo: !!u.is_demo }
}

export async function requireUser(event: H3Event, roles?: readonly Role[]): Promise<User> {
  const session = await getUserSession(event)
  const id = (session.user as { id?: number } | undefined)?.id
  if (!id) throw createError({ statusCode: 401, statusMessage: 'Please sign in.' })
  const { useDb } = await import('./db')
  const user = one<User>(useDb(), 'SELECT * FROM users WHERE id = ?', id)
  if (!user || !user.active) {
    await clearUserSession(event)
    throw createError({ statusCode: 401, statusMessage: 'Your account is not active. Please sign in again.' })
  }
  event.context.user = { id: user.id, email: user.email, role: user.role }
  if (roles && !roles.includes(user.role)) {
    throw createError({ statusCode: 403, statusMessage: 'You do not have access to this page.' })
  }
  return user
}

/** The setup endpoint only answers requests from this computer (SUBMISSION.md 3.3 rule 3). */
export function isLocalRequest(event: H3Event): boolean {
  let ip = event.node.req.socket.remoteAddress ?? ''
  // `npm run dev` only: Nuxt's dev server passes requests on through an internal socket, so the
  // real address is in the x-forwarded-for header it sets. The built system never trusts that header.
  if (import.meta.dev && !ip) {
    const fwd = event.node.req.headers['x-forwarded-for']
    ip = ((Array.isArray(fwd) ? fwd[0] : fwd) ?? '').split(',')[0]?.trim() ?? ''
  }
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)
}

export function setupComplete(db: DB): boolean {
  const admin = one(db, 'SELECT id FROM users WHERE role = ? AND active = 1 LIMIT 1', 'admin')
  return !!admin && getSetting('SETUP_COMPLETE') === '1'
}

/** Items a supplier may submit prices for: the items SAP has a price for from this supplier. */
export function supplierItemIds(db: DB, vendorId: string): Set<string> {
  return new Set(all<{ material_id: string }>(db, 'SELECT DISTINCT material_id FROM sap_prices WHERE vendor_id = ?', vendorId).map(r => r.material_id))
}

// Simple per-IP limiter for sign-in attempts, in addition to the per-account lockout
const attempts = new Map<string, number[]>()
export function tooManyAttempts(key: string, max = 20, windowMs = 15 * 60_000): boolean {
  const now = Date.now()
  const recent = (attempts.get(key) ?? []).filter(t => now - t < windowMs)
  recent.push(now)
  attempts.set(key, recent)
  return recent.length > max
}
