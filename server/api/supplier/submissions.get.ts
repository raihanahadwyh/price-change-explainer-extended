// GET /api/supplier/submissions - this supplier's own history only (PR-7). Nothing is overwritten.
import { useDb, all } from '../../utils/db'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, ['supplier'])
  return all(useDb(),
    `SELECT s.id, s.material_id AS materialId, m.description, s.price, s.currency, s.price_unit AS priceUnit, s.effective_date AS effectiveDate,
            s.reason, s.status, s.change_pct AS changePct, s.flagged, s.submitted_at AS submittedAt, s.decided_at AS decidedAt,
            s.decision_reason AS decisionReason
       FROM submissions s LEFT JOIN materials m ON m.id = s.material_id
      WHERE s.vendor_id = ? ORDER BY s.submitted_at DESC LIMIT 500`, user.vendor_id!)
})
