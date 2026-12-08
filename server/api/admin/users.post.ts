// POST /api/admin/users - the administrator creates an account (PR-6). No default passwords.
import { z } from 'zod'
import { useDb } from '../../utils/db'
import { requireUser, emailSchema, passwordSchema, ROLES } from '../../utils/auth'
import { createUser } from '../../utils/accounts'

const Body = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(100),
  email: emailSchema,
  role: z.enum(ROLES),
  vendorId: z.string().regex(/^\d{10}$/).nullable().optional(),
  password: passwordSchema,
})

export default defineEventHandler(async (event) => {
  const admin = await requireUser(event, ['admin'])
  const parsed = await readValidatedBody(event, b => Body.safeParse(b))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Check the form.' })
  const id = await createUser(useDb(), parsed.data, admin.id, event)
  return { id }
})
