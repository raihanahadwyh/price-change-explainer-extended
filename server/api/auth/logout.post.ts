import { useDb } from '../../utils/db'
import { audit } from '../../utils/audit'

export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  const id = (session.user as { id?: number } | undefined)?.id
  if (id) audit(useDb(), { action: 'logout', entity: 'user', entityId: id, userId: id }, event)
  await clearUserSession(event)
  return { ok: true }
})
