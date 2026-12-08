// POST /api/admin/import - run the import job again (PR-9). Read only on the legacy files.
import { useDb } from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { runImport } from '../../utils/import/run'
import { dataFolders } from '../../utils/settings'
import { audit } from '../../utils/audit'

export default defineEventHandler(async (event) => {
  const admin = await requireUser(event, ['admin'])
  const db = useDb()
  const f = dataFolders()
  try {
    const summary = await runImport(db, f.exports, f.company, admin.id)
    audit(db, { action: 'import run', entity: 'import', newValue: summary }, event)
    return summary
  }
  catch (e) {
    throw createError({ statusCode: 400, statusMessage: `Import failed: ${(e as Error).message}` })
  }
})
