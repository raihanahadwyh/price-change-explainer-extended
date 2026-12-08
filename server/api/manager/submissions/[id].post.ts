// POST /api/manager/submissions/:id - approve or reject (with a reason).
import { z } from 'zod'
import { useDb } from '../../../utils/db'
import { requireUser } from '../../../utils/auth'
import { DecisionInput, decideSubmission } from '../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, ['item_manager', 'admin'])
  const { id } = await getValidatedRouterParams(event, p => z.object({ id: z.coerce.number().int().positive() }).parse(p))
  const parsed = await readValidatedBody(event, b => DecisionInput.safeParse(b))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Check the form.' })
  return decideSubmission(useDb(), user, id, parsed.data, event)
})
