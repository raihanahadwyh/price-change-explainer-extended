// POST /api/procurement/products/:id/explain - the AI answer, called from the server only (PR-12).
import { z } from 'zod'
import { useDb } from '../../../../utils/db'
import { requireUser } from '../../../../utils/auth'
import { explainProduct } from '../../../../utils/explain'
import { todayMY } from '../../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, ['procurement', 'item_manager', 'admin'])
  const { id } = await getValidatedRouterParams(event, p => z.object({ id: z.string().regex(/^\d{18}$/) }).parse(p))
  const body = await readValidatedBody(event, b => z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(todayMY()) }).parse(b ?? {}))
  const result = await explainProduct(useDb(), id, body.date, user.id)
  if (!result) throw createError({ statusCode: 404, statusMessage: 'Product not found.' })
  return result
})
