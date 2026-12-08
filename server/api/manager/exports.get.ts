import { useDb, all } from '../../utils/db'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  await requireUser(event, ['item_manager', 'admin'])
  return all(useDb(), `SELECT export_batch AS batch, min(exported_at) AS exportedAt, count(*) AS prices
                         FROM submissions WHERE export_batch IS NOT NULL GROUP BY export_batch ORDER BY exportedAt DESC`)
})
