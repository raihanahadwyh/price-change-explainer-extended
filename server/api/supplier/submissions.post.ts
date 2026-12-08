// POST /api/supplier/submissions - submit a new price with its reason (checked again here, PR-10).
import { useDb } from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { SubmissionInput, createSubmission } from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, ['supplier'])
  const parsed = await readValidatedBody(event, b => SubmissionInput.safeParse(b))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Check the form.' })
  return createSubmission(useDb(), user, parsed.data, event)
})
