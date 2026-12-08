import { describe, it, expect, beforeAll } from 'vitest'
import type { DB } from '../server/utils/db'
import { one } from '../server/utils/db'
import { compareProduct, reproduces } from '../server/utils/costing'
import { lastImport } from '../server/utils/import/run'
import { freshDb } from './helpers'

let db: DB
beforeAll(async () => { db = await freshDb() })

describe('import and re-costing', () => {
  it('imports the sample and records the run', () => {
    const r = lastImport(db)!
    expect(r.status).toBe('ok')
    const s = JSON.parse(r.summary)
    expect(s.products).toBe(3)
  })

  it('reproduces SAP unit cost for every item without submissions', () => {
    const { matched, total } = reproduces(db)
    expect(total).toBeGreaterThan(0)
    expect(matched).toBe(total)
  })

  it('reproduces the SAP material cost of a product and compares with last year', () => {
    const c = compareProduct(db, '000000000000200001', '2026-12-01')!
    expect(c.totals.sap).toBe('61.6005')
    expect(c.totals.reproducesSap).toBe(true)
    expect(c.totals.new).toBe('61.6005')
    expect(c.totals.old).toBe('58.0214')
    expect(c.lines.every(l => l.direction === 'same')).toBe(true)
  })

  it('stores prices as exact decimal text', () => {
    const p = one<{ t: string }>(db, "SELECT typeof(precise_price) AS t FROM sap_prices LIMIT 1")!
    expect(p.t).toBe('text')
  })
})
