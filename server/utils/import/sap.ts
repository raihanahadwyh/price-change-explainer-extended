// Reads the SAP export files (read only), as in Scenario 1's clean_sap_exports.py.
// List reports: page headers, repeated column headers, "*" subtotals and "**" totals are removed;
// "1.234,56" and "3,45-" are parsed; the SAP subtotals are used as control totals.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import Decimal from 'decimal.js'

const MAX_BYTES = 20 * 1024 * 1024
const DATA_LINE = /^\d{10,18};/

export class ImportError extends Error {}

export function sapNumber(text: string): Decimal {
  let s = text.trim()
  if (!s) throw new ImportError('empty number')
  const negative = s.endsWith('-')
  if (negative) s = s.slice(0, -1)
  s = s.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(s)) throw new ImportError(`not a number: ${text}`)
  const d = new Decimal(s)
  return negative ? d.neg() : d
}

/** "01.10.2025" -> "2025-10-01" */
export function sapDate(text: string): string {
  const m = text.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!m) throw new ImportError(`not a date: ${text}`)
  return `${m[3]}-${m[2]}-${m[1]}`
}

/** TCURR.GDATU inverted date: 99999999 - YYYYMMDD */
export function invertedDate(text: string): string {
  const real = String(99999999 - Number(text.trim()))
  return `${real.slice(0, 4)}-${real.slice(4, 6)}-${real.slice(6, 8)}`
}

function readLines(path: string): string[] {
  if (statSync(path).size > MAX_BYTES) throw new ImportError(`${path} is too large`)
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
}

function splitReport(path: string) {
  const data: { line: number, c: string[] }[] = []
  const subtotals: string[][] = []
  let grand: string[] | null = null
  readLines(path).forEach((l, i) => {
    const c = l.split(';').map(x => x.trim())
    if (DATA_LINE.test(l)) data.push({ line: i + 1, c })
    else if (l.startsWith('**')) grand = c
    else if (l.startsWith('*')) subtotals.push(c)
  })
  return { data, subtotals, grand: grand as string[] | null }
}

function check(ok: boolean, msg: string) {
  if (!ok) throw new ImportError(`Control total failed: ${msg}`)
}

export interface SapData {
  bom: { product: string, productDesc: string, itemNo: string, component: string, componentDesc: string, qty: Decimal, uom: string, source: string }[]
  costed: Map<string, { unitCost: Decimal, value: Decimal, source: string }>
  productCost: Map<string, { cost: Decimal, desc: string }>
  conditions: { vendor: string, vendorName: string, material: string, netPrice: Decimal, currency: string, per: number, uom: string, validFrom: string, validTo: string | null, source: string }[]
  vendors: { id: string, name: string, country: string, currency: string }[]
  materials: { id: string, type: string, description: string, uom: string }[]
  rates: { currency: string, validFrom: string, rate: Decimal }[]
  costingDate: string
}

export function readSapExports(dir: string): SapData {
  const file = (n: string) => join(dir, n)
  // BOM
  const b = splitReport(file('SAP_EXPORT_BOM.csv'))
  const bom = b.data.map(({ line, c }) => ({
    product: c[0]!, productDesc: c[1]!, itemNo: c[2]!, component: c[3]!, componentDesc: c[4]!,
    qty: sapNumber(c[5]!), uom: c[6]!, source: `SAP_EXPORT_BOM.csv line ${line}`,
  }))
  check(b.grand !== null && bom.length === Number(b.grand![4]), 'BOM line count')

  // Costed BOM
  const cb = splitReport(file('SAP_EXPORT_COSTED_BOM.csv'))
  const costed = new Map<string, { unitCost: Decimal, value: Decimal, source: string }>()
  const sums = new Map<string, Decimal>()
  for (const { line, c } of cb.data) {
    const value = sapNumber(c[8]!)
    costed.set(`${c[0]}|${c[3]}`, { unitCost: sapNumber(c[7]!), value, source: `SAP_EXPORT_COSTED_BOM.csv line ${line}` })
    sums.set(c[0]!, (sums.get(c[0]!) ?? new Decimal(0)).plus(value))
  }
  const productCost = new Map<string, { cost: Decimal, desc: string }>()
  const descs = new Map(bom.map(r => [r.product, r.productDesc]))
  for (const s of cb.subtotals) {
    const product = s[4]!.replace('Material cost', '').replace(/[\s:]/g, '')
    const cost = sapNumber(s[8]!)
    check(sums.get(product)!.minus(cost).abs().lte('0.0005'), `material cost of ${product}`)
    productCost.set(product, { cost, desc: descs.get(product) ?? product })
  }
  const head = readLines(file('SAP_EXPORT_COSTED_BOM.csv')).slice(0, 6).join(' ')
  const cd = head.match(/(\d{2}\.\d{2}\.\d{4})/)
  const costingDate = cd ? sapDate(cd[1]!) : new Date().toISOString().slice(0, 10)

  // Price conditions
  const pc = splitReport(file('SAP_EXPORT_PRICE_CONDITIONS.csv'))
  const conditions = pc.data.map(({ line, c }) => {
    const validTo = sapDate(c[9]!)
    return {
      vendor: c[0]!, vendorName: c[1]!, material: c[2]!, netPrice: sapNumber(c[4]!), currency: c[5]!,
      per: sapNumber(c[6]!).toNumber(), uom: c[7]!, validFrom: sapDate(c[8]!),
      validTo: validTo === '9999-12-31' ? null : validTo, source: `SAP_EXPORT_PRICE_CONDITIONS.csv line ${line}`,
    }
  })
  check(pc.grand !== null && conditions.length === Number(pc.grand![4]), 'price condition count')

  // SE16 tables (tab separated, 3-line preamble)
  const se16 = (name: string) => {
    const lines = readLines(file(name))
    const header = lines[3]!.split('\t').map(x => x.trim())
    const rows = lines.slice(4).filter(l => l.trim()).map(l => {
      const cells = l.split('\t').map(x => x.trim())
      return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? '']))
    })
    const expected = Number(lines[1]!.split(':')[1])
    check(rows.length === expected, `${name} row count`)
    return rows
  }
  const vendors = se16('SE16_LFA1.txt').map(r => ({ id: r.LIFNR!, name: r.NAME1!, country: r.LAND1!, currency: r.WAERS! }))
  const materials = se16('SE16_MARA.txt').map(r => ({ id: r.MATNR!, type: r.MTART!, description: r.MAKTX!, uom: r.MEINS! }))
  const rates = se16('SE16_TCURR.txt').map(r => ({
    currency: r.FCURR!, validFrom: invertedDate(r.GDATU!),
    rate: new Decimal(r.UKURS!).times(r.TFACT!).div(r.FFACT!),
  }))
  return { bom, costed, productCost, conditions, vendors, materials, rates, costingDate }
}
