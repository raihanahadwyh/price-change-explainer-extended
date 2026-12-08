import { useDb, all } from '../../utils/db'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  await requireUser(event, ['procurement', 'item_manager', 'admin'])
  return all(useDb(), `SELECT p.id, p.description, p.sap_material_cost AS sapCost, p.old_material_cost AS oldCost,
      (SELECT count(*) FROM submissions s JOIN bom_lines b ON b.component_id = s.material_id AND b.product_id = p.id WHERE s.status = 'approved') AS approvedSubmissions
    FROM products p ORDER BY p.description`)
})
