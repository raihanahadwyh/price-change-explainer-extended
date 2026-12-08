// GET /api/supplier/items - only the items this supplier supplies, with its latest price (PR-7).
import { useDb, all } from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { latestPrice } from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, ['supplier'])
  const db = useDb()
  const items = all<{ material_id: string, description: string, uom: string }>(db,
    `SELECT DISTINCT p.material_id, COALESCE(m.description, p.material_id) AS description, m.uom
       FROM sap_prices p LEFT JOIN materials m ON m.id = p.material_id WHERE p.vendor_id = ? ORDER BY description`, user.vendor_id!)
  return items.map(i => ({ id: i.material_id, description: i.description, uom: i.uom, latest: latestPrice(db, user.vendor_id!, i.material_id) }))
})
