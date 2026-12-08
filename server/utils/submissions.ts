// The price submission workflow (PR-8):
//   supplier submits (pending) -> item manager approves or rejects with a reason -> an approved price takes effect on its date
//   -> approved prices are exported as a file for the item manager to enter into SAP (PR-9).
import { createError } from 'h3'
import type { H3Event } from 'h3'
import { z } from 'zod'
import Decimal from 'decimal.js'
import type { DB } from './db'
import { all, one, run, tx } from './db'
import { audit } from './audit'
import { fxRate } from './costing'
import { supplierItemIds, type User } from './auth'

export const FLAG_LIMIT_PCT = 30
export const CURRENCIES = ['MYR', 'USD', 'EUR', 'CNY'] as const

/** Today's date in Malaysia (effective dates are Malaysian calendar dates, UTC+08:00). */
export function todayMY(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10)
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-01.')
  .refine(d => !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().startsWith(d), 'This date does not exist.')

export const SubmissionInput = z.object({
  materialId: z.string().regex(/^\d{18}$/, 'Choose an item.'),
  price: z.string().trim()
    .regex(/^\d{1,9}(\.\d{1,4})?$/, 'Enter the price as a number with up to 4 decimals, for example 12.50.')
    .refine((p) => { try { return new Decimal(p).gt(0) } catch { return false } }, 'The price must be more than 0.'),
  currency: z.enum(CURRENCIES, { message: 'Choose a currency.' }),
  priceUnit: z.union([z.literal(1), z.literal(100), z.literal(1000)], { message: 'Choose price per 1, 100 or 1000 units.' }),
  effectiveDate: isoDate,
  reason: z.string().trim().min(5, 'Give the reason for the change (at least 5 characters).').max(500, 'Keep the reason under 500 characters.'),
})
export type SubmissionInput = z.infer<typeof SubmissionInput>

export const DecisionInput = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().max(500).default(''),
  reasonChecked: z.boolean().default(false),
}).superRefine((d, ctx) => {
  if (d.decision === 'rejected' && d.reason.length < 5) ctx.addIssue({ code: 'custom', message: 'Give the supplier a reason for the rejection (at least 5 characters).', path: ['reason'] })
  if (d.decision === 'approved' && !d.reasonChecked) ctx.addIssue({ code: 'custom', message: 'Confirm that you have checked the supplier\'s reason.', path: ['reasonChecked'] })
})

/** The supplier's latest price for an item: its latest approved submission, else its current SAP price. */
export function latestPrice(db: DB, vendorId: string, materialId: string, date = todayMY()) {
  const sub = one<{ price: string, currency: string, price_unit: number, effective_date: string }>(db,
    `SELECT price, currency, price_unit, effective_date FROM submissions
      WHERE vendor_id = ? AND material_id = ? AND status = 'approved' ORDER BY effective_date DESC, decided_at DESC LIMIT 1`, vendorId, materialId)
  const sap = one<{ precise_price: string, currency: string, price_unit: number, valid_from: string }>(db,
    `SELECT precise_price, currency, price_unit, valid_from FROM sap_prices
      WHERE vendor_id = ? AND material_id = ? AND valid_from <= ? AND (valid_to IS NULL OR valid_to >= ?)
      ORDER BY valid_from DESC LIMIT 1`, vendorId, materialId, date, date)
  if (sub && (!sap || sub.effective_date >= sap.valid_from)) return { price: sub.price, currency: sub.currency, priceUnit: sub.price_unit, from: 'approved submission', since: sub.effective_date }
  if (sap) return { price: sap.precise_price, currency: sap.currency, priceUnit: sap.price_unit, from: 'SAP', since: sap.valid_from }
  return null
}

/** % change between two prices, compared per one unit in MYR when the currency differs. */
export function changePct(db: DB, prev: { price: string, currency: string, priceUnit: number }, next: { price: string, currency: string, priceUnit: number }, date = todayMY()): Decimal {
  const toMyr = (p: typeof prev) => new Decimal(p.price).div(p.priceUnit).times(p.currency === next.currency ? 1 : fxRate(db, p.currency, date))
  const a = toMyr(prev)
  const b = prev.currency === next.currency ? new Decimal(next.price).div(next.priceUnit) : new Decimal(next.price).div(next.priceUnit).times(fxRate(db, next.currency, date))
  return a.isZero() ? new Decimal(0) : b.minus(a).div(a).times(100)
}

export function createSubmission(db: DB, user: User, input: SubmissionInput, event?: H3Event, now = new Date()) {
  if (user.role !== 'supplier' || !user.vendor_id) throw createError({ statusCode: 403, statusMessage: 'Only supplier accounts can submit prices.' })
  if (!supplierItemIds(db, user.vendor_id).has(input.materialId)) {
    throw createError({ statusCode: 403, statusMessage: 'You can only submit prices for items you supply.' })
  }
  const today = todayMY(now)
  if (input.effectiveDate < today) throw createError({ statusCode: 400, statusMessage: 'The effective date cannot be in the past.' })
  if (input.effectiveDate > `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`) throw createError({ statusCode: 400, statusMessage: 'The effective date must be within the next two years.' })

  const prev = latestPrice(db, user.vendor_id, input.materialId, today)
  const pct = prev ? changePct(db, prev, input, today) : null
  const flagged = pct !== null && pct.abs().gt(FLAG_LIMIT_PCT)
  try {
    const id = Number(run(db,
      `INSERT INTO submissions (vendor_id, material_id, price, currency, price_unit, effective_date, reason, previous_price, previous_currency,
         previous_price_unit, change_pct, flagged, submitted_by, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      user.vendor_id, input.materialId, new Decimal(input.price).toString(), input.currency, input.priceUnit, input.effectiveDate, input.reason,
      prev?.price ?? null, prev?.currency ?? null, prev?.priceUnit ?? null, pct?.toDecimalPlaces(2).toString() ?? null, flagged ? 1 : 0,
      user.id, now.toISOString()).lastInsertRowid)
    audit(db, { action: 'price submitted', entity: 'submission', entityId: id, oldValue: prev, newValue: { ...input, changePct: pct?.toDecimalPlaces(2).toString(), flagged }, reason: input.reason, userId: user.id, userEmail: user.email }, event)
    return { id, flagged, changePct: pct?.toDecimalPlaces(2).toString() ?? null }
  }
  catch (e) {
    if (String((e as Error).message).includes('UNIQUE')) {
      throw createError({ statusCode: 409, statusMessage: 'You already have a pending submission for this item and date. Wait for the item manager to decide on it.' })
    }
    throw e
  }
}

export function decideSubmission(db: DB, user: User, id: number, input: z.infer<typeof DecisionInput>, event?: H3Event) {
  return tx(db, () => {
    const s = one<{ id: number, status: string, vendor_id: string, material_id: string, price: string, currency: string, price_unit: number, effective_date: string, reason: string }>(db,
      'SELECT * FROM submissions WHERE id = ?', id)
    if (!s) throw createError({ statusCode: 404, statusMessage: 'Submission not found.' })
    if (s.status !== 'pending') throw createError({ statusCode: 409, statusMessage: `This submission has already been ${s.status}.` })
    run(db, 'UPDATE submissions SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ? WHERE id = ? AND status = \'pending\'',
      input.decision, user.id, new Date().toISOString(), input.reason || null, id)
    audit(db, {
      action: input.decision === 'approved' ? 'submission approved' : 'submission rejected', entity: 'submission', entityId: id,
      oldValue: { status: 'pending' }, newValue: { status: input.decision, price: s.price, currency: s.currency, priceUnit: s.price_unit, effectiveDate: s.effective_date },
      reason: input.reason || s.reason, userId: user.id, userEmail: user.email,
    }, event)
    if (input.decision === 'approved') {
      audit(db, { action: 'price changed', entity: 'item price', entityId: `${s.vendor_id}/${s.material_id}`, newValue: { price: s.price, currency: s.currency, priceUnit: s.price_unit, effectiveDate: s.effective_date, submissionId: id }, reason: s.reason, userId: user.id, userEmail: user.email }, event)
    }
    return { id, status: input.decision }
  })
}

/** Approved prices not yet exported: one CSV file for the item manager to enter into SAP (ME12). */
export function exportForSap(db: DB, user: User, event?: H3Event) {
  return tx(db, () => {
    const rows = all<Record<string, string | number>>(db,
      `SELECT s.id, s.vendor_id, v.name AS vendor_name, s.material_id, m.description, s.price, s.currency, s.price_unit, s.effective_date,
              s.reason, s.decided_at, u.email AS approved_by, v.in_sap
         FROM submissions s LEFT JOIN vendors v ON v.id = s.vendor_id LEFT JOIN materials m ON m.id = s.material_id
         LEFT JOIN users u ON u.id = s.decided_by
        WHERE s.status = 'approved' AND s.exported_at IS NULL ORDER BY s.effective_date, s.id`)
    if (!rows.length) return null
    const batch = `SAP-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`
    const at = new Date().toISOString()
    for (const r of rows) run(db, 'UPDATE submissions SET exported_at = ?, export_batch = ? WHERE id = ?', at, batch, r.id)
    audit(db, { action: 'prices exported for SAP', entity: 'export', entityId: batch, newValue: { submissions: rows.map(r => r.id) }, userId: user.id, userEmail: user.email }, event)
    return { batch, csv: exportCsv(db, batch) }
  })
}

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v)
  if (/^[=+\-@]/.test(s)) s = `'${s}` // no spreadsheet formulas from supplier text
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function exportCsv(db: DB, batch: string): string {
  const rows = all<Record<string, unknown>>(db,
    `SELECT s.vendor_id, v.name AS vendor_name, s.material_id, m.description, s.price, s.currency, s.price_unit, s.effective_date,
            s.reason, s.id AS submission_id, u.email AS approved_by, s.decided_at AS approved_at,
            CASE WHEN v.in_sap = 1 THEN '' ELSE 'supplier not in SAP' END AS note
       FROM submissions s LEFT JOIN vendors v ON v.id = s.vendor_id LEFT JOIN materials m ON m.id = s.material_id
       LEFT JOIN users u ON u.id = s.decided_by WHERE s.export_batch = ? ORDER BY s.effective_date, s.id`, batch)
  const header = ['Vendor (LIFNR)', 'Vendor name', 'Material (MATNR)', 'Description', 'Net price', 'Currency', 'Price unit', 'Valid from', 'Reason', 'Submission', 'Approved by', 'Approved at', 'Note']
  return [header.join(','), ...rows.map(r => Object.values(r).map(csvCell).join(','))].join('\r\n') + '\r\n'
}
