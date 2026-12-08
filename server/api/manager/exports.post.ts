// POST /api/manager/exports - export approved prices not yet exported, as a CSV file for SAP (PR-9).
import { useDb } from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { exportForSap } from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, ['item_manager', 'admin'])
  const result = exportForSap(useDb(), user, event)
  if (!result) throw createError({ statusCode: 404, statusMessage: 'There are no approved prices waiting to be exported.' })
  return result
})
