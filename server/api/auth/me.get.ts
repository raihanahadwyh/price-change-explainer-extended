// GET /api/auth/me - who is signed in (or null). Also says whether first-run setup is still needed.
import { useDb, one } from '../../utils/db'
import { publicUser, setupComplete, type User } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const db = useDb()
  const session = await getUserSession(event)
  const id = (session.user as { id?: number } | undefined)?.id
  const user = id ? one<User>(db, 'SELECT * FROM users WHERE id = ? AND active = 1', id) : undefined
  const vendor = user?.vendor_id ? one<{ name: string }>(db, 'SELECT name FROM vendors WHERE id = ?', user.vendor_id) : undefined
  return { user: user ? { ...publicUser(user), vendorName: vendor?.name ?? null } : null, setupNeeded: !setupComplete(db) }
})
