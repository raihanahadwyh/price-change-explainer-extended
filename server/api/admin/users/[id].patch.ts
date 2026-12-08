// PATCH /api/admin/users/:id - disable or enable an account, unlock it, or set a new password.
import { z } from 'zod'
import { useDb, one, run } from '../../../utils/db'
import { requireUser, passwordSchema, hashUserPassword } from '../../../utils/auth'
import { audit } from '../../../utils/audit'

const Body = z.object({ active: z.boolean().optional(), unlock: z.boolean().optional(), password: passwordSchema.optional() })

export default defineEventHandler(async (event) => {
  const admin = await requireUser(event, ['admin'])
  const { id } = await getValidatedRouterParams(event, p => z.object({ id: z.coerce.number().int().positive() }).parse(p))
  const parsed = await readValidatedBody(event, b => Body.safeParse(b))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Check the form.' })
  const db = useDb()
  const user = one<{ id: number, active: number, email: string }>(db, 'SELECT id, active, email FROM users WHERE id = ?', id)
  if (!user) throw createError({ statusCode: 404, statusMessage: 'Account not found.' })
  if (id === admin.id && parsed.data.active === false) throw createError({ statusCode: 400, statusMessage: 'You cannot disable your own account.' })
  if (parsed.data.active !== undefined) {
    run(db, 'UPDATE users SET active = ? WHERE id = ?', parsed.data.active ? 1 : 0, id)
    audit(db, { action: parsed.data.active ? 'account enabled' : 'account disabled', entity: 'user', entityId: id, oldValue: { active: !!user.active }, newValue: { active: parsed.data.active } }, event)
  }
  if (parsed.data.unlock) {
    run(db, 'UPDATE users SET locked_until = NULL, failed_logins = 0 WHERE id = ?', id)
    audit(db, { action: 'account unlocked', entity: 'user', entityId: id }, event)
  }
  if (parsed.data.password) {
    run(db, 'UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?', await hashUserPassword(parsed.data.password), id)
    audit(db, { action: 'password reset', entity: 'user', entityId: id }, event)
  }
  return { ok: true }
})
