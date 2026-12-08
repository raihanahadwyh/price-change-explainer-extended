// POST /api/setup/complete - saves the settings, imports the data and creates the first administrator.
// Local only, only once. Writes only the settings file and the database.
import { z } from 'zod'
import { guardSetup } from '../../utils/setupGuard'
import { saveSettings, getSetting, dataFolders } from '../../utils/settings'
import { testKey } from '../../utils/aiKey'
import { useDb } from '../../utils/db'
import { runImport } from '../../utils/import/run'
import { createUser, createDemoAccounts, DEMO_PASSWORD } from '../../utils/accounts'
import { emailSchema, passwordSchema } from '../../utils/auth'
import { audit } from '../../utils/audit'

const Body = z.object({
  key: z.string().max(300).optional(),
  model: z.string().trim().min(1).max(100),
  useSample: z.boolean(),
  exports: z.string().max(500).default(''),
  company: z.string().max(500).default(''),
  admin: z.object({ name: z.string().trim().min(2).max(100), email: emailSchema, password: passwordSchema }),
})

export default defineEventHandler(async (event) => {
  guardSetup(event)
  const parsed = await readValidatedBody(event, b => Body.safeParse(b))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message ?? 'Check the form.' })
  const body = parsed.data
  const key = body.key || getSetting('LLM_API_KEY')
  if (!key) throw createError({ statusCode: 400, statusMessage: 'Paste your AI key and press Test key.' })
  const test = await testKey(key, body.model)
  if (!test.ok) throw createError({ statusCode: 400, statusMessage: test.message })

  saveSettings({
    LLM_API_KEY: key, LLM_MODEL: body.model, USE_SAMPLE_DATA: body.useSample ? '1' : '0',
    EXPORTS_DIR: body.useSample ? '' : body.exports, COMPANY_FILES_DIR: body.useSample ? '' : body.company,
  })
  const db = useDb()
  const folders = dataFolders()
  let summary
  try {
    summary = await runImport(db, folders.exports, folders.company, null)
  }
  catch (e) {
    throw createError({ statusCode: 400, statusMessage: `The files could not be read: ${(e as Error).message}` })
  }
  const adminId = await createUser(db, { ...body.admin, role: 'admin' }, null, event)
  const demo = body.useSample ? await createDemoAccounts(db, event) : []
  saveSettings({ SETUP_COMPLETE: '1' })
  audit(db, { action: 'setup completed', entity: 'settings', newValue: { sample: body.useSample, model: body.model }, userId: adminId, userEmail: body.admin.email }, event)
  return { ok: true, import: summary, demoAccounts: demo, demoPassword: demo.length ? DEMO_PASSWORD : null }
})
