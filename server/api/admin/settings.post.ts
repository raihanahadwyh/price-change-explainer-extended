// POST /api/admin/settings - change the AI key or model (the "Settings" that reopens the first-run choices).
// The key is tested first and never sent back to the browser.
import { z } from 'zod'
import { requireUser } from '../../utils/auth'
import { saveSettings, getSetting, maskedKey } from '../../utils/settings'
import { testKey } from '../../utils/aiKey'
import { useDb } from '../../utils/db'
import { audit } from '../../utils/audit'

const Body = z.object({ key: z.string().max(300).optional(), model: z.string().trim().min(1).max(100) })

export default defineEventHandler(async (event) => {
  await requireUser(event, ['admin'])
  const body = await readValidatedBody(event, b => Body.parse(b))
  const key = body.key || getSetting('LLM_API_KEY') || ''
  const test = await testKey(key, body.model)
  if (!test.ok) throw createError({ statusCode: 400, statusMessage: test.message })
  saveSettings({ ...(body.key ? { LLM_API_KEY: body.key } : {}), LLM_MODEL: body.model })
  audit(useDb(), { action: 'AI settings changed', entity: 'settings', newValue: { model: body.model, keyChanged: !!body.key } }, event)
  return { ok: true, key: maskedKey(), message: test.message }
})
