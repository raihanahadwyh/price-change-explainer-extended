// Re-costing a product, the way SAP costs a BOM (worked out from CS03 and the exports):
//   unit cost of an item = simple average, over all suppliers with a price valid on the costing date,
//   of (price / price unit) converted to MYR at the latest exchange rate on or before that date.
// Approved submissions replace that supplier's price from their effective date.
// Without submissions this reproduces today's SAP cost exactly (checked by reproduces() after every import).
import Decimal from 'decimal.js'
import type { DB } from './db'
import { all, one } from './db'

Decimal.set({ precision: 40 })

export interface SupplierPrice {
  vendorId: string
  vendorName: string
  currency: string
  price: string
  priceUnit: number
  perOneMyr: Decimal
  from: 'SAP' | 'submission'
  submissionId?: number
  effectiveDate: string
}

export function fxRate(db: DB, currency: string, date: string): Decimal {
  if (currency === 'MYR') return new Decimal(1)
  const r = one<{ rate: string }>(db, 'SELECT rate FROM fx_rates WHERE currency = ? AND valid_from <= ? ORDER BY valid_from DESC LIMIT 1', currency, date)
  if (!r) throw new Error(`No ${currency} exchange rate on or before ${date}`)
  return new Decimal(r.rate)
}

export function supplierPrices(db: DB, material: string, date: string, useSubmissions: boolean): SupplierPrice[] {
  const sap = all<{ vendor_id: string, name: string, precise_price: string, currency: string, price_unit: number, valid_from: string }>(db,
    `SELECT p.vendor_id, COALESCE(v.name, p.vendor_id) AS name, p.precise_price, p.currency, p.price_unit, p.valid_from
       FROM sap_prices p LEFT JOIN vendors v ON v.id = p.vendor_id
      WHERE p.material_id = ? AND p.valid_from <= ? AND (p.valid_to IS NULL OR p.valid_to >= ?)
      ORDER BY p.vendor_id`, material, date, date)
  const prices: SupplierPrice[] = sap.map(r => ({
    vendorId: r.vendor_id, vendorName: r.name, currency: r.currency, price: r.precise_price, priceUnit: r.price_unit,
    perOneMyr: new Decimal(r.precise_price).div(r.price_unit).times(fxRate(db, r.currency, date)),
    from: 'SAP', effectiveDate: r.valid_from,
  }))
  if (!useSubmissions) return prices
  for (const p of prices) {
    const s = one<{ id: number, price: string, currency: string, price_unit: number, effective_date: string }>(db,
      `SELECT id, price, currency, price_unit, effective_date FROM submissions
        WHERE vendor_id = ? AND material_id = ? AND status = 'approved' AND effective_date <= ?
        ORDER BY effective_date DESC, decided_at DESC LIMIT 1`, p.vendorId, material, date)
    if (s && s.effective_date >= p.effectiveDate) {
      Object.assign(p, {
        currency: s.currency, price: s.price, priceUnit: s.price_unit, from: 'submission', submissionId: s.id, effectiveDate: s.effective_date,
        perOneMyr: new Decimal(s.price).div(s.price_unit).times(fxRate(db, s.currency, date)),
      })
    }
  }
  return prices
}

export function unitCost(prices: SupplierPrice[]): Decimal {
  if (!prices.length) return new Decimal(0)
  return prices.reduce((s, p) => s.plus(p.perOneMyr), new Decimal(0)).div(prices.length)
}

export interface CompareLine {
  component: string
  description: string
  qty: string
  oldUnit: string | null
  sapUnit: string
  newUnit: string
  direction: 'up' | 'down' | 'same'
  contributionVsSap: string
  contributionVsOld: string | null
  suppliers: SupplierPrice[]
  oldSource: string | null
  sapSource: string
}

export function compareProduct(db: DB, productId: string, date: string) {
  const product = one<{ id: string, description: string, sap_material_cost: string, sap_costing_date: string, old_material_cost: string | null, old_source: string | null }>(db,
    'SELECT * FROM products WHERE id = ?', productId)
  if (!product) return null
  const lines = all<{ component_id: string, description: string, qty: string, sap_unit_cost: string, sap_value: string, source: string, old_unit: string | null, old_ext: string | null, old_source: string | null }>(db,
    `SELECT b.component_id, COALESCE(m.description, b.component_id) AS description, b.qty, b.sap_unit_cost, b.sap_value, b.source,
            o.unit_cost AS old_unit, o.ext_cost AS old_ext, o.source AS old_source
       FROM bom_lines b LEFT JOIN materials m ON m.id = b.component_id
       LEFT JOIN old_bom_lines o ON o.product_id = b.product_id AND o.component_id = b.component_id
      WHERE b.product_id = ? ORDER BY b.item_no`, productId)
  let newTotal = new Decimal(0)
  let reproduced = new Decimal(0)
  const out: CompareLine[] = lines.map((l) => {
    const qty = new Decimal(l.qty)
    const withSubs = supplierPrices(db, l.component_id, date, true)
    const sapUnit = new Decimal(l.sap_unit_cost)
    const newUnit = unitCost(withSubs)
    reproduced = reproduced.plus(unitCost(supplierPrices(db, l.component_id, product.sap_costing_date, false)).toDecimalPlaces(5).times(qty))
    newTotal = newTotal.plus(newUnit.times(qty))
    const diff = newUnit.toDecimalPlaces(5).minus(sapUnit)
    return {
      component: l.component_id, description: l.description, qty: l.qty,
      oldUnit: l.old_unit, sapUnit: l.sap_unit_cost, newUnit: newUnit.toDecimalPlaces(5).toString(),
      direction: diff.gt(0) ? 'up' : diff.lt(0) ? 'down' : 'same',
      contributionVsSap: diff.times(qty).toDecimalPlaces(4).toString(),
      contributionVsOld: l.old_ext === null ? null : newUnit.times(qty).minus(l.old_ext).toDecimalPlaces(4).toString(),
      suppliers: withSubs, oldSource: l.old_source, sapSource: l.source,
    }
  })
  const sapTotal = new Decimal(product.sap_material_cost)
  return {
    product: { id: product.id, description: product.description },
    date,
    totals: {
      old: product.old_material_cost,
      sap: product.sap_material_cost,
      sapCostingDate: product.sap_costing_date,
      reproducedSap: reproduced.toDecimalPlaces(4).toString(),
      reproducesSap: reproduced.toDecimalPlaces(4).minus(sapTotal).abs().lte('0.0005'),
      new: newTotal.toDecimalPlaces(4).toString(),
      changeVsSap: newTotal.minus(sapTotal).toDecimalPlaces(4).toString(),
      changeVsSapPct: newTotal.minus(sapTotal).div(sapTotal).times(100).toDecimalPlaces(2).toString(),
      changeVsOld: product.old_material_cost ? newTotal.minus(product.old_material_cost).toDecimalPlaces(4).toString() : null,
      changeVsOldPct: product.old_material_cost ? newTotal.minus(product.old_material_cost).div(product.old_material_cost).times(100).toDecimalPlaces(2).toString() : null,
    },
    lines: out,
    sources: { old: product.old_source, sap: 'SAP_EXPORT_COSTED_BOM.csv' },
  }
}

/** After an import: does re-costing without submissions reproduce SAP's unit cost for every item? */
export function reproduces(db: DB): { matched: number, total: number } {
  const items = all<{ component_id: string, sap_unit_cost: string, sap_costing_date: string }>(db,
    `SELECT DISTINCT b.component_id, b.sap_unit_cost, p.sap_costing_date FROM bom_lines b JOIN products p ON p.id = b.product_id`)
  let matched = 0
  for (const i of items) {
    const u = unitCost(supplierPrices(db, i.component_id, i.sap_costing_date, false)).toDecimalPlaces(5)
    if (u.equals(i.sap_unit_cost)) matched++
  }
  return { matched, total: items.length }
}
