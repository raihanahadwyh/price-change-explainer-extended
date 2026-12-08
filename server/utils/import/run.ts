// The import job (PR-9): reads the exported files (read only) and refreshes the legacy copy in our database.
// It can be run again at any time; accounts, submissions and the audit trail are never touched.
// A supplier or item that SAP does not know is recorded as an issue, not dropped.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import Decimal from 'decimal.js'
import type { DB } from '../db'
import { tx, run, one } from '../db'
import { readSapExports } from './sap'
import { readPriceLists, readOldBoms, type Issue } from './excel'

export interface ImportSummary {
  products: number
  items: number
  suppliers: number
  sapPrices: number
  pricesWithExcelPrecision: number
  quotes2027: number
  issues: number
  reproducesSap: { matched: number, total: number }
}

export function folderCheck(exportsDir: string, companyDir: string): string | null {
  if (!exportsDir || !existsSync(join(exportsDir, 'SAP_EXPORT_COSTED_BOM.csv'))) return 'The SAP export folder does not contain SAP_EXPORT_COSTED_BOM.csv.'
  if (!companyDir || !existsSync(join(companyDir, 'price_lists')) || !existsSync(join(companyDir, 'Old Product Bom'))) {
    return 'The company files folder must contain the "price_lists" and "Old Product Bom" folders.'
  }
  return null
}

export async function runImport(db: DB, exportsDir: string, companyDir: string, userId: number | null): Promise<ImportSummary> {
  const problem = folderCheck(exportsDir, companyDir)
  if (problem) throw new Error(problem)
  const startedAt = new Date().toISOString()
  const runId = Number(run(db, 'INSERT INTO import_runs (started_at, status, started_by) VALUES (?, ?, ?)', startedAt, 'running', userId).lastInsertRowid)
  try {
    const sap = readSapExports(exportsDir)
    const issues: Issue[] = []
    const entries = await readPriceLists(join(companyDir, 'price_lists'), sap.vendors, issues)
    const oldBoms = await readOldBoms(join(companyDir, 'Old Product Bom'), issues)

    // Excel keeps 4 decimals where the SAP export shows 2. Use the Excel price only when it rounds to SAP's price.
    const byPair = new Map<string, typeof entries>()
    for (const e of entries) {
      if (!e.vendor || !e.price || !e.effectiveDate || e.awaitingReply) continue
      const k = `${e.vendor}|${e.material}`
      byPair.set(k, [...(byPair.get(k) ?? []), e])
    }
    let precise = 0
    const sapRows = sap.conditions.map((c) => {
      const end = c.validTo ?? sap.costingDate
      const cands = (byPair.get(`${c.vendor}|${c.material}`) ?? [])
        .filter(e => e.effectiveDate! <= end && e.currency === c.currency)
        .sort((a, b) => a.effectiveDate!.localeCompare(b.effectiveDate!))
      const best = cands.at(-1)
      let value = c.netPrice
      if (best) {
        const asSap = best.price!.times(c.per).div(best.per ?? c.per)
        if (asSap.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).equals(c.netPrice)) {
          value = asSap
          precise++
        }
        else if (best.effectiveDate! >= c.validFrom) {
          issues.push({ kind: 'Excel price differs from SAP', detail: `${best.price} ${best.currency} per ${best.per ?? c.per} in Excel, SAP ${c.netPrice} per ${c.per}`, source: best.source })
        }
      }
      return { ...c, precise: value }
    })

    const known = new Set(sap.materials.map(m => m.id))
    for (const l of sap.bom) if (!known.has(l.component)) issues.push({ kind: 'item not in SAP material master', detail: l.component, source: l.source })

    const summary = tx(db, () => {
      for (const t of ['bom_lines', 'old_bom_lines', 'products', 'sap_prices', 'fx_rates', 'quotes', 'materials']) db.exec(`DELETE FROM ${t}`)
      // vendors: keep rows referenced by accounts, refresh the rest
      for (const v of sap.vendors) {
        run(db, `INSERT INTO vendors (id, name, country, currency, in_sap) VALUES (?, ?, ?, ?, 1)
                 ON CONFLICT(id) DO UPDATE SET name = excluded.name, country = excluded.country, currency = excluded.currency, in_sap = 1`,
        v.id, v.name, v.country, v.currency)
      }
      for (const m of sap.materials) run(db, 'INSERT INTO materials (id, description, material_type, uom) VALUES (?, ?, ?, ?)', m.id, m.description, m.type, m.uom)
      for (const r of sap.rates) run(db, 'INSERT OR REPLACE INTO fx_rates (currency, valid_from, rate) VALUES (?, ?, ?)', r.currency, r.validFrom, r.rate.toString())
      for (const c of sapRows) {
        run(db, `INSERT INTO sap_prices (vendor_id, material_id, net_price, precise_price, currency, price_unit, valid_from, valid_to, source)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, c.vendor, c.material, c.netPrice.toString(), c.precise.toString(), c.currency, c.per, c.validFrom, c.validTo, c.source)
      }
      const oldByProduct = new Map(oldBoms.map(o => [o.product, o]))
      for (const [product, p] of sap.productCost) {
        const old = oldByProduct.get(product)
        run(db, `INSERT INTO products (id, description, sap_material_cost, sap_costing_date, old_material_cost, old_costing_date, old_source)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`, product, p.desc, p.cost.toString(), sap.costingDate, old?.materialCost.toString() ?? null, old?.costingDate ?? null, old?.source ?? null)
        if (!old) issues.push({ kind: 'no Old Product Bom file', detail: product })
      }
      for (const l of sap.bom) {
        const c = sap.costed.get(`${l.product}|${l.component}`)
        if (!c) { issues.push({ kind: 'BOM line not costed', detail: `${l.product} ${l.component}`, source: l.source }); continue }
        run(db, `INSERT INTO bom_lines (product_id, component_id, item_no, qty, uom, sap_unit_cost, sap_value, source)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, l.product, l.component, l.itemNo, l.qty.toString(), l.uom, c.unitCost.toString(), c.value.toString(), c.source)
      }
      for (const o of oldBoms) {
        for (const l of o.lines) {
          run(db, 'INSERT OR REPLACE INTO old_bom_lines (product_id, component_id, qty, unit_cost, ext_cost, source) VALUES (?, ?, ?, ?, ?, ?)',
            o.product, l.component, l.qty.toString(), l.unitCost.toString(), l.extCost.toString(), l.source)
        }
      }
      let quotes = 0
      for (const e of entries) {
        if (!e.effectiveDate || e.effectiveDate < '2027-01-01') continue
        run(db, `INSERT INTO quotes (vendor_id, material_id, supplier_as_written, price, currency, price_unit, effective_date, remark, status, source)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, e.vendor, e.material, e.supplierAsWritten, e.price?.toString() ?? null, e.currency,
        e.per, e.effectiveDate, e.reason, e.awaitingReply ? 'awaiting reply' : (e.price ? 'quoted' : 'no price'), e.source)
        quotes++
      }
      for (const i of issues) run(db, 'INSERT INTO import_issues (run_id, kind, detail, source) VALUES (?, ?, ?, ?)', runId, i.kind, i.detail, i.source ?? null)
      return { quotes }
    })

    const { reproduces } = await import('../costing')
    const check = reproduces(db)
    const result: ImportSummary = {
      products: sap.productCost.size,
      items: new Set(sap.bom.map(b => b.component)).size,
      suppliers: sap.vendors.length,
      sapPrices: sapRows.length,
      pricesWithExcelPrecision: precise,
      quotes2027: summary.quotes,
      issues: issues.length,
      reproducesSap: check,
    }
    run(db, 'UPDATE import_runs SET finished_at = ?, status = ?, summary = ? WHERE id = ?', new Date().toISOString(), 'ok', JSON.stringify(result), runId)
    return result
  }
  catch (e) {
    run(db, 'UPDATE import_runs SET finished_at = ?, status = ?, summary = ? WHERE id = ?', new Date().toISOString(), 'failed', String((e as Error).message), runId)
    throw e
  }
}

export function lastImport(db: DB) {
  return one<{ id: number, finished_at: string, status: string, summary: string }>(db, 'SELECT * FROM import_runs ORDER BY id DESC LIMIT 1')
}
