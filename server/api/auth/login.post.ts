// POST /api/auth/login - sign in. Failed attempts are counted; 5 in a row lock the account for 15 minutes (PR-6).
import { z } from 'zod'
import { useDb, one, run } from '../../utils/db'
import { audit } from '../../utils/audit'
import { checkPassword, hashUserPassword, publicUser, tooManyAttempts, MAX_FAILED_LOGINS, LOCK_MINUTES, type User } from '../../utils/auth'

let dummyHash: Promise<string> | null = null

const Body = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().min(1).max(200) })

export default defineEventHandler(async (event) => {
  const body = await readValidatedBody(event, b => Body.safeParse(b))
  if (!body.success) throw createError({ statusCode: 400, statusMessage: 'Enter your email and password.' })
  const ip = event.node.req.socket.remoteAddress ?? 'unknown'
  if (tooManyAttempts(`login:${ip}`)) throw createError({ statusCode: 429, statusMessage: 'Too many sign-in attempts. Wait 15 minutes and try again.' })

  const db = useDb()
  const user = one<User & { password_hash: string }>(db, 'SELECT * FROM users WHERE email = ?', body.data.email)
  const now = new Date()
  const wrong = createError({ statusCode: 401, statusMessage: 'Wrong email or password.' })

  if (!user) {
    dummyHash ??= hashUserPassword('not-a-real-password-1')
    await checkPassword(body.data.password, await dummyHash) // takes as long as a real check, so emails cannot be guessed by timing
    audit(db, { action: 'login failed', entity: 'user', reason: 'unknown email' }, event)
    throw wrong
  }
  if (!user.active) {
    audit(db, { action: 'login failed', entity: 'user', entityId: user.id, reason: 'account disabled', userId: user.id, userEmail: user.email }, event)
    throw createError({ statusCode: 403, statusMessage: 'This account has been disabled. Contact your administrator.' })
  }
  if (user.locked_until && new Date(user.locked_until) > now) {
    audit(db, { action: 'login failed', entity: 'user', entityId: user.id, reason: 'account locked', userId: user.id, userEmail: user.email }, event)
    throw createError({ statusCode: 423, statusMessage: `Too many wrong passwords. The account is locked until ${new Date(user.locked_until).toLocaleTimeString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}.` })
  }
  if (!(await checkPassword(body.data.password, user.password_hash))) {
    const failed = user.failed_logins + 1
    const lock = failed >= MAX_FAILED_LOGINS ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null
    run(db, 'UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', lock ? 0 : failed, lock, user.id)
    audit(db, { action: lock ? 'account locked' : 'login failed', entity: 'user', entityId: user.id, reason: 'wrong password', userId: user.id, userEmail: user.email }, event)
    throw wrong
  }
  run(db, 'UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', user.id)
  await replaceUserSession(event, { user: { id: user.id } })
  audit(db, { action: 'login', entity: 'user', entityId: user.id, userId: user.id, userEmail: user.email }, event)
  return publicUser(user)
})
