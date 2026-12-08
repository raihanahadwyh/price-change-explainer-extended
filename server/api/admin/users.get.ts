import { useDb, all } from '../../utils/db'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  await requireUser(event, ['admin'])
  const db = useDb()
  return {
    users: all(db, `SELECT u.id, u.email, u.name, u.role, u.vendor_id AS vendorId, v.name AS vendorName, u.active, u.is_demo AS isDemo,
                           u.locked_until AS lockedUntil, u.created_at AS createdAt FROM users u LEFT JOIN vendors v ON v.id = u.vendor_id ORDER BY u.role, u.email`),
    vendors: all(db, 'SELECT id, name FROM vendors WHERE in_sap = 1 ORDER BY name'),
  }
})
