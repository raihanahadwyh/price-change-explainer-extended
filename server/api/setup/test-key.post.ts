import { z } from 'zod'
import { guardSetup } from '../../utils/setupGuard'
import { testKey } from '../../utils/aiKey'
import { getSetting } from '../../utils/settings'

const Body = z.object({ key: z.string().max(300).optional(), model: z.string().trim().min(1).max(100) })

export default defineEventHandler(async (event) => {
  guardSetup(event)
  const body = await readValidatedBody(event, b => Body.parse(b))
  const key = body.key || getSetting('LLM_API_KEY')
  if (!key) return { ok: false, message: 'Paste your key first.' }
  return testKey(key, body.model)
})
