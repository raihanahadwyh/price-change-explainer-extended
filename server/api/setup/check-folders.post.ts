// Says in plain words what was found in the chosen folders.
import { z } from 'zod'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { guardSetup } from '../../utils/setupGuard'

const Body = z.object({ exports: z.string().max(500).default(''), company: z.string().max(500).default('') })
const SAP = ['SAP_EXPORT_BOM.csv', 'SAP_EXPORT_COSTED_BOM.csv', 'SAP_EXPORT_PRICE_CONDITIONS.csv', 'SE16_LFA1.txt', 'SE16_MARA.txt', 'SE16_TCURR.txt']

export default defineEventHandler(async (event) => {
  guardSetup(event)
  const { exports, company } = await readValidatedBody(event, b => Body.parse(b))
  const result: Record<string, { ok: boolean, message: string }> = {}
  if (exports) {
    if (!existsSync(exports)) result.exports = { ok: false, message: 'This folder does not exist.' }
    else {
      const found = SAP.filter(f => existsSync(join(exports, f)))
      const ok = found.length === SAP.length
      result.exports = { ok, message: `Found ${found.length} of the ${SAP.length} SAP export files.${ok ? '' : ' Missing: ' + SAP.filter(f => !found.includes(f)).join(', ')}` }
    }
  }
  if (company) {
    const count = (sub: string) => (existsSync(join(company, sub)) ? readdirSync(join(company, sub)).filter(f => f.endsWith('.xlsx')).length : 0)
    const lists = count('price_lists')
    const boms = count('Old Product Bom')
    result.company = existsSync(company)
      ? { ok: lists > 0 && boms > 0, message: `Found ${lists} price lists and ${boms} old product BOM files.` }
      : { ok: false, message: 'This folder does not exist.' }
  }
  return result
})
