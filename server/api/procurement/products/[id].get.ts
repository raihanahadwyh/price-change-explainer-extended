// GET /api/procurement/products/:id?date=YYYY-MM-DD - re-costed with approved prices, compared with SAP today and FY2025.
import { z } from 'zod'
import { useDb } from '../../../utils/db'
import { requireUser } from '../../../utils/auth'
import { compareProduct } from '../../../utils/costing'
import { todayMY } from '../../../utils/submissions'

export default defineEventHandler(async (event) => {
  await requireUser(event, ['procurement', 'item_manager', 'admin'])
  const { id } = await getValidatedRouterParams(event, p => z.object({ id: z.string().regex(/^\d{18}$/) }).parse(p))
  const { date } = await getValidatedQuery(event, q => z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(todayMY()) }).parse(q))
  const result = compareProduct(useDb(), id, date)
  if (!result) throw createError({ statusCode: 404, statusMessage: 'Product not found.' })
  return {
    ...result,
    lines: result.lines.map(l => ({
      ...l,
      suppliers: l.suppliers.map(s => ({ vendorName: s.vendorName, currency: s.currency, price: s.price, priceUnit: s.priceUnit, from: s.from, submissionId: s.submissionId ?? null, effectiveDate: s.effectiveDate, perOneMyr: s.perOneMyr.toDecimalPlaces(5).toString() })),
    })),
  }
})
