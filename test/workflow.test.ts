// Price validation, role rules and the approval flow (PR-8, PR-10, PR-13), on a fresh database from sample_data.
import { describe, it, expect, beforeAll } from 'vitest'
import Decimal from 'decimal.js'
import type { DB } from '../server/utils/db'
import { one, run, all } from '../server/utils/db'
import type { User } from '../server/utils/auth'
import { passwordSchema } from '../server/utils/auth'
import { createUser } from '../server/utils/accounts'
import { SubmissionInput, DecisionInput, createSubmission, decideSubmission, exportForSap, latestPrice, todayMY } from '../server/utils/submissions'
import { compareProduct, supplierPrices, unitCost } from '../server/utils/costing'
import { freshDb } from './helpers'

let db: DB
let supplier: User
let other: User
let manager: User
let itemId: string
const today = todayMY()

const user = (id: number) => one<User>(db, 'SELECT * FROM users WHERE id = ?', id)!
const valid = (over: Partial<Record<string, unknown>> = {}) => SubmissionInput.parse({
  materialId: itemId, price: '1.0000', currency: 'MYR', priceUnit: 1, effectiveDate: today, reason: 'Aluminium price up', ...over,
})

beforeAll(async () => {
  db = await freshDb()
  const vendors = all<{ vendor_id: string }>(db, 'SELECT vendor_id FROM sap_prices GROUP BY vendor_id ORDER BY count(*) DESC LIMIT 2')
  supplier = user(await createUser(db, { email: 's1@test.example', name: 'S1', role: 'supplier', vendorId: vendors[0]!.vendor_id, password: 'Password-123' }, null))
  other = user(await createUser(db, { email: 's2@test.example', name: 'S2', role: 'supplier', vendorId: vendors[1]!.vendor_id, password: 'Password-123' }, null))
  manager = user(await createUser(db, { email: 'm@test.example', name: 'M', role: 'item_manager', password: 'Password-123' }, null))
  // an item of the first supplier that is in a sample product's BOM
  itemId = one<{ m: string }>(db, `SELECT p.material_id AS m FROM sap_prices p JOIN bom_lines b ON b.component_id = p.material_id
                                    WHERE p.vendor_id = ? AND p.valid_to IS NULL LIMIT 1`, supplier.vendor_id)!.m
})

describe('price validation (server-side schema)', () => {
  it('accepts a normal submission', () => {
    expect(SubmissionInput.safeParse({ materialId: '0'.repeat(12) + '100005', price: '12.5', currency: 'MYR', priceUnit: 100, effectiveDate: '2027-01-01', reason: 'Resin cost up' }).success).toBe(true)
  })
  it.each([
    ['zero price', { price: '0' }],
    ['negative price', { price: '-1' }],
    ['more than 4 decimals', { price: '1.23456' }],
    ['text as price', { price: '12,50' }],
    ['unknown currency', { currency: 'GBP' }],
    ['price per 10', { priceUnit: 10 }],
    ['impossible date', { effectiveDate: '2027-02-30' }],
    ['blank reason', { reason: '    ' }],
    ['too short reason', { reason: 'up' }],
    ['reason over 500 characters', { reason: 'x'.repeat(501) }],
  ])('refuses %s', (_name, over) => {
    expect(SubmissionInput.safeParse({ materialId: '0'.repeat(12) + '100005', price: '1', currency: 'MYR', priceUnit: 1, effectiveDate: '2027-01-01', reason: 'Resin cost up', ...over }).success).toBe(false)
  })
  it('a rejection needs a reason and an approval needs the reason checked', () => {
    expect(DecisionInput.safeParse({ decision: 'rejected', reason: '' }).success).toBe(false)
    expect(DecisionInput.safeParse({ decision: 'approved' }).success).toBe(false)
    expect(DecisionInput.safeParse({ decision: 'approved', reasonChecked: true }).success).toBe(true)
  })
  it('passwords must be long and mix letters and numbers', () => {
    expect(passwordSchema.safeParse('short1').success).toBe(false)
    expect(passwordSchema.safeParse('onlyletters').success).toBe(false)
    expect(passwordSchema.safeParse('Letters-and-123').success).toBe(true)
  })
})

describe('role rules', () => {
  it('only suppliers can submit', () => {
    expect(() => createSubmission(db, manager, valid())).toThrow(/Only supplier accounts/)
  })
  it('a supplier can only submit for its own items', () => {
    const notTheirs = one<{ m: string }>(db, 'SELECT material_id AS m FROM sap_prices WHERE material_id NOT IN (SELECT material_id FROM sap_prices WHERE vendor_id = ?) LIMIT 1', other.vendor_id)!.m
    expect(() => createSubmission(db, other, valid({ materialId: notTheirs }))).toThrow(/items you supply/)
  })
  it('effective dates in the past are refused', () => {
    expect(() => createSubmission(db, supplier, valid({ effectiveDate: '2020-01-01' }))).toThrow(/past/)
  })
})

describe('approval flow', () => {
  let subId: number
  let newPrice: Decimal

  it('creates a pending submission and compares it with the latest price', () => {
    const prev = latestPrice(db, supplier.vendor_id!, itemId)!
    newPrice = new Decimal(prev.price).times(1.1).toDecimalPlaces(4)
    const r = createSubmission(db, supplier, valid({ price: newPrice.toString(), currency: prev.currency, priceUnit: prev.priceUnit }))
    subId = r.id
    expect(r.flagged).toBe(false)
    expect(Number(r.changePct)).toBeCloseTo(10, 0)
    expect(one<{ status: string }>(db, 'SELECT status FROM submissions WHERE id = ?', subId)!.status).toBe('pending')
  })

  it('prevents a double submission for the same item and date', () => {
    expect(() => createSubmission(db, supplier, valid({ price: newPrice.toString() }))).toThrow(/already have a pending/)
  })

  it('flags a change above 30%', () => {
    const prev = latestPrice(db, supplier.vendor_id!, itemId)!
    const r = createSubmission(db, supplier, valid({ price: new Decimal(prev.price).times(1.5).toDecimalPlaces(4).toString(), currency: prev.currency, priceUnit: prev.priceUnit, effectiveDate: '2027-06-01' }))
    expect(r.flagged).toBe(true)
    decideSubmission(db, manager, r.id, { decision: 'rejected', reason: 'Send the price index please', reasonChecked: false })
    expect(one<{ status: string, decision_reason: string }>(db, 'SELECT status, decision_reason FROM submissions WHERE id = ?', r.id)).toMatchObject({ status: 'rejected', decision_reason: 'Send the price index please' })
  })

  it('a pending price does not change the cost', () => {
    const before = unitCost(supplierPrices(db, itemId, today, true))
    expect(before.equals(unitCost(supplierPrices(db, itemId, today, false)))).toBe(true)
  })

  it('approval makes it the latest price and re-costs the product', () => {
    const before = unitCost(supplierPrices(db, itemId, today, false))
    const n = supplierPrices(db, itemId, today, false).length
    decideSubmission(db, manager, subId, { decision: 'approved', reason: '', reasonChecked: true })
    expect(latestPrice(db, supplier.vendor_id!, itemId)!.price).toBe(newPrice.toString())
    const prices = supplierPrices(db, itemId, today, true)
    expect(prices.find(p => p.vendorId === supplier.vendor_id)!.from).toBe('submission')
    const after = unitCost(prices)
    // only this supplier's price changed, so the average moves by (its change in MYR) / number of suppliers
    const own = prices.find(p => p.vendorId === supplier.vendor_id)!.perOneMyr
    const ownBefore = supplierPrices(db, itemId, today, false).find(p => p.vendorId === supplier.vendor_id)!.perOneMyr
    expect(after.minus(before).toDecimalPlaces(10).equals(own.minus(ownBefore).div(n).toDecimalPlaces(10))).toBe(true)
    const product = one<{ product_id: string }>(db, 'SELECT product_id FROM bom_lines WHERE component_id = ? LIMIT 1', itemId)!.product_id
    const c = compareProduct(db, product, today)!
    expect(c.totals.reproducesSap).toBe(true) // today's SAP cost is still reproduced without submissions
    expect(c.lines.find(l => l.component === itemId)!.direction).toBe('up')
    const sum = c.lines.reduce((s, l) => s.plus(l.contributionVsSap), new Decimal(0))
    expect(sum.minus(c.totals.changeVsSap).abs().lte('0.001')).toBe(true) // contributions add up to the change
  })

  it('a price takes effect only from its effective date', () => {
    const product = one<{ product_id: string }>(db, 'SELECT product_id FROM bom_lines WHERE component_id = ? LIMIT 1', itemId)!.product_id
    const yesterday = new Date(Date.parse(today) - 86400_000).toISOString().slice(0, 10)
    expect(compareProduct(db, product, yesterday)!.lines.find(l => l.component === itemId)!.direction).toBe('same')
  })

  it('cannot be decided twice', () => {
    expect(() => decideSubmission(db, manager, subId, { decision: 'rejected', reason: 'changed my mind', reasonChecked: false })).toThrow(/already been approved/)
  })

  it('exports approved prices once, for SAP', () => {
    const e = exportForSap(db, manager)!
    expect(e.csv).toContain(newPrice.toString())
    expect(e.csv.split('\r\n')[0]).toContain('Material (MATNR)')
    expect(exportForSap(db, manager)).toBeNull()
  })

  it('records everything in the audit trail, which cannot be changed', () => {
    const actions = all<{ action: string }>(db, 'SELECT action FROM audit_log').map(a => a.action)
    expect(actions).toEqual(expect.arrayContaining(['price submitted', 'submission approved', 'submission rejected', 'price changed', 'prices exported for SAP', 'account created']))
    expect(() => run(db, 'UPDATE audit_log SET action = ? WHERE id = 1', 'x')).toThrow(/append-only/)
    expect(() => run(db, 'DELETE FROM audit_log')).toThrow(/append-only/)
  })
})
