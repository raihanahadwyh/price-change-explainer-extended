// Reads the company's Excel files (read only), as in Scenario 1's clean_company_files.py.
// Price lists come in 4 layouts, detected from the header row. Formulas are never evaluated.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import Decimal from 'decimal.js'

const MAX_BYTES = 10 * 1024 * 1024
const YELLOW = 'FFF2CC' // legend in every price list: "yellow = no reply yet from supplier"
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const LAYOUTS: Record<string, { keys: string[], cols: Record<string, string> }> = {
  A: { keys: ['date', 'supplier', 'cur', 'price', 'why'],
    cols: { date: 'date', supplier: 'supplier', currency: 'cur', price: 'price', reason: 'why' } },
  B: { keys: ['supplier', 'local/os', 'effective', 'new price'],
    cols: { supplier: 'supplier', origin: 'local/os', date: 'effective', currency: 'cur', per: 'per', price: 'new price', reason: 'reason (supplier)' } },
  C: { keys: ['no.', 'date', 'vendor', 'after'],
    cols: { date: 'date', supplier: 'vendor', currency: 'curr', price: 'after', reason: 'remarks' } },
  D: { keys: ['eff. date', 'supplier name', 'unit price'],
    cols: { date: 'eff. date', supplier: 'supplier name', origin: 'origin', currency: 'ccy', per: 'uom qty', price: 'unit price', reason: 'supplier remarks' } },
}

export interface PriceListEntry {
  material: string
  supplierAsWritten: string
  vendor: string | null
  effectiveDate: string | null
  currency: string
  price: Decimal | null
  per: number | null
  reason: string
  awaitingReply: boolean
  source: string
}

export interface OldBom {
  product: string
  costingDate: string
  materialCost: Decimal
  lines: { component: string, qty: Decimal, unitCost: Decimal, extCost: Decimal, source: string }[]
  source: string
}

export interface Issue { kind: string, detail: string, source?: string }

// ---------------------------------------------------------------- cell helpers

function raw(v: ExcelJS.CellValue): unknown {
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('richText' in v) return v.richText.map(t => t.text).join('')
    if ('formula' in v || 'sharedFormula' in v) return { formula: true }
    if ('text' in v) return v.text
    if ('result' in v) return (v as { result: unknown }).result
  }
  return v
}

export function text(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'object' && !(v instanceof Date)) return ''
  return String(v).replace(/\s+/g, ' ').trim()
}

export function toDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) // day first, as used in Malaysia
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
  m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/)
  if (m && MONTHS.includes(m[2]!.toLowerCase())) {
    const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return `${year}-${String(MONTHS.indexOf(m[2]!.toLowerCase()) + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
  }
  throw new Error(`unrecognised date ${s}`)
}

/** Number or "CNY 21.58" -> [number, currency written in the cell] */
export function toDecimal(v: unknown): [Decimal | null, string | null] {
  if (v === null || v === undefined || v === '') return [null, null]
  if (typeof v === 'number') return [new Decimal(String(v)), null]
  const s = String(v).trim().replace(/,/g, '')
  const m = s.match(/^([A-Z]{3})?\s*(-?\d+(?:\.\d+)?)$/)
  if (m) return [new Decimal(m[2]!), m[1] ?? null]
  throw new Error(`not a number: ${s}`)
}

function toPer(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  if (['pc', 'pcs', 'ea', 'each'].includes(String(v).trim().toLowerCase())) return 1
  const [d] = toDecimal(v)
  return d ? d.toNumber() : null
}

// ---------------------------------------------------------------- supplier names

export function normName(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\b(SDN BHD|SDN|BHD|CO LTD|LTD|CO|GMBH|INC|JSC|CORP|PTE)\b/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

export function matchSupplier(name: string, vendors: { id: string, name: string }[]): { id: string | null, how: string } {
  const key = normName(name)
  if (!key) return { id: null, how: 'blank' }
  const normed = vendors.map(v => ({ ...v, key: normName(v.name) }))
  const exact = normed.find(v => v.key === key)
  if (exact) return { id: exact.id, how: 'exact' }
  const words = key.split(' ')
  const prefix = normed.filter(v => v.key.split(' ').slice(0, words.length).join(' ') === key)
  if (prefix.length === 1) return { id: prefix[0]!.id, how: 'short name' }
  return { id: null, how: prefix.length > 1 ? 'ambiguous' : 'unknown' }
}

// ---------------------------------------------------------------- files

function xlsxFiles(folder: string, issues: Issue[]): string[] {
  return readdirSync(folder).filter((n) => {
    if (n.startsWith('~$')) return false
    if (!n.toLowerCase().endsWith('.xlsx')) {
      issues.push({ kind: 'skipped file', detail: 'not an .xlsx file', source: n })
      return false
    }
    if (statSync(join(folder, n)).size > MAX_BYTES) {
      issues.push({ kind: 'skipped file', detail: 'file too large', source: n })
      return false
    }
    return true
  }).sort()
}

async function load(path: string) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(path)
  return wb
}

export async function readPriceLists(folder: string, vendors: { id: string, name: string }[], issues: Issue[]): Promise<PriceListEntry[]> {
  const out: PriceListEntry[] = []
  for (const name of xlsxFiles(folder, issues)) {
    try {
      const wb = await load(join(folder, name))
      const fileMat = name.match(/^PriceList_(\d{6})_/)?.[1]
      for (const ws of wb.worksheets) {
        // header row and layout
        let layout: string | null = null
        let headerRow = 0
        let labels: Record<string, number> = {}
        for (let r = 1; r <= Math.min(15, ws.rowCount) && !layout; r++) {
          const lab: Record<string, number> = {}
          ws.getRow(r).eachCell((c, col) => { const t = text(raw(c.value)).toLowerCase(); if (t) lab[t] = col })
          for (const [key, def] of Object.entries(LAYOUTS)) {
            if (def.keys.every(k => k in lab)) { layout = key; headerRow = r; labels = lab; break }
          }
        }
        if (!layout) {
          issues.push({ kind: 'no header', detail: 'no known price-list header found; sheet skipped', source: `${name} / ${ws.name}` })
          continue
        }
        // material number: on the sheet (rows 1-4) or in the file name
        let sheetMat: string | undefined
        for (let r = 1; r <= 4 && !sheetMat; r++) {
          ws.getRow(r).eachCell((c) => { sheetMat ??= text(raw(c.value)).match(/\b(1\d{5})\b/)?.[1] })
        }
        const mat = (sheetMat || fileMat || '').padStart(18, '0')
        const cols = Object.fromEntries(Object.entries(LAYOUTS[layout]!.cols).map(([k, h]) => [k, labels[h]]))
        let lastSupplier = ''
        for (let r = headerRow + 1; r <= ws.rowCount; r++) {
          const row = ws.getRow(r)
          const get = (k: string) => (cols[k] ? raw(row.getCell(cols[k]!).value) : null)
          const values: unknown[] = []
          row.eachCell(c => values.push(raw(c.value)))
          if (!values.some(v => text(v) !== '')) continue
          if (/^-+\s*\d{4}\s*-+$/.test(text(values[0]))) continue // "--- 2024 ---"
          let supplier = text(get('supplier'))
          if (layout === 'B') {
            if (supplier) lastSupplier = supplier
            supplier = supplier || lastSupplier
          }
          const source = `${name} / ${ws.name} / row ${r}`
          let eff: string | null = null
          try { eff = toDate(get('date')) }
          catch (e) { issues.push({ kind: 'bad date', detail: String((e as Error).message), source }) }
          let price: Decimal | null = null
          let written: string | null = null
          try { [price, written] = toDecimal(get('price')) }
          catch { issues.push({ kind: 'price not a number', detail: text(get('price')), source }) }
          const currency = text(get('currency')).toUpperCase()
          if (written && written !== currency) issues.push({ kind: 'currency mismatch', detail: `price written as ${written}, column says ${currency}`, source })
          let per: number | null = null
          try { per = toPer(get('per')) }
          catch { per = null }
          const match = matchSupplier(supplier, vendors)
          if (!match.id) issues.push({ kind: 'supplier not in SAP', detail: `${supplier} (${match.how})`, source })
          let awaiting = false
          row.eachCell((c) => {
            const f = c.fill as { type?: string, fgColor?: { argb?: string } } | undefined
            if (f?.type === 'pattern' && f.fgColor?.argb?.toUpperCase().endsWith(YELLOW)) awaiting = true
          })
          out.push({
            material: mat, supplierAsWritten: supplier, vendor: match.id, effectiveDate: eff, currency,
            price, per, reason: text(get('reason')), awaitingReply: awaiting, source,
          })
        }
      }
    }
    catch (e) {
      issues.push({ kind: 'unreadable file', detail: (e as Error).message, source: name })
    }
  }
  return out
}

export async function readOldBoms(folder: string, issues: Issue[]): Promise<OldBom[]> {
  const out: OldBom[] = []
  for (const name of xlsxFiles(folder, issues)) {
    try {
      const wb = await load(join(folder, name))
      const ws = wb.getWorksheet('Costing FY2025') ?? wb.worksheets[0]!
      const product = text(raw(ws.getCell('C2').value)).padStart(18, '0')
      const costingDate = toDate(raw(ws.getCell('G3').value)) ?? ''
      const lines: OldBom['lines'] = []
      let total: Decimal | null = null
      for (let r = 8; r <= ws.rowCount; r++) {
        const row = ws.getRow(r)
        const a = text(raw(row.getCell(1).value))
        // Merged category headings ("PLASTIC PARTS") repeat their text in every merged cell: only digits are a part number
        const partCell = row.getCell(2)
        const part = partCell.isMerged && partCell.master !== partCell ? null : raw(partCell.value)
        if (/^\d{4,18}$/.test(text(part))) {
          lines.push({
            component: text(part).padStart(18, '0'),
            qty: toDecimal(raw(row.getCell(4).value))[0]!,
            unitCost: toDecimal(raw(row.getCell(12).value))[0]!,
            extCost: toDecimal(raw(row.getCell(13).value))[0]!,
            source: `${name} / ${ws.name} / row ${r}`,
          })
        }
        if (a.toUpperCase().startsWith('TOTAL MATERIAL COST')) total = toDecimal(raw(row.getCell(13).value))[0]
      }
      const sum = lines.reduce((s, l) => s.plus(l.extCost), new Decimal(0))
      if (!total || sum.minus(total).abs().gt('0.001')) {
        issues.push({ kind: 'old BOM total', detail: `lines add up to ${sum}, sheet says ${total}`, source: name })
      }
      out.push({ product, costingDate, materialCost: total ?? sum, lines, source: name })
    }
    catch (e) {
      issues.push({ kind: 'unreadable file', detail: (e as Error).message, source: name })
    }
  }
  return out
}
