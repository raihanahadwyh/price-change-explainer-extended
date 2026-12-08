// GET /api/manager/submissions?status=pending - the approval queue (item managers and administrators).
import { z } from 'zod'
import { useDb, all } from '../../utils/db'
import { requireUser } from '../../utils/auth'

const Query = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'all']).default('pending') })

export default defineEventHandler(async (event) => {
  await requireUser(event, ['item_manager', 'admin'])
  const { status } = await getValidatedQuery(event, q => Query.parse(q))
  return all(useDb(),
    `SELECT s.id, s.vendor_id AS vendorId, v.name AS vendorName, v.in_sap AS vendorInSap, s.material_id AS materialId, m.description,
            s.price, s.currency, s.price_unit AS priceUnit, s.effective_date AS effectiveDate, s.reason, s.status,
            s.previous_price AS previousPrice, s.previous_currency AS previousCurrency, s.previous_price_unit AS previousPriceUnit,
            s.change_pct AS changePct, s.flagged, s.submitted_at AS submittedAt, s.decided_at AS decidedAt,
            s.decision_reason AS decisionReason, d.email AS decidedBy, s.export_batch AS exportBatch
       FROM submissions s LEFT JOIN vendors v ON v.id = s.vendor_id LEFT JOIN materials m ON m.id = s.material_id
       LEFT JOIN users d ON d.id = s.decided_by
      WHERE (? = 'all' OR s.status = ?) ORDER BY s.flagged DESC, s.submitted_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 500`, status, status)
})
