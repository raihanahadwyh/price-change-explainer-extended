// GET /api/health - state of the app and its database (PR-2). No personal data.
import { useDb, one } from '../utils/db'
import { lastImport } from '../utils/import/run'

export default defineEventHandler((event) => {
  try {
    const db = useDb()
    one(db, 'SELECT 1')
    const migration = one<{ v: number }>(db, 'SELECT max(version) AS v FROM schema_migrations')
    const imp = lastImport(db)
    return {
      status: 'ok',
      version: '1.0.0',
      uptimeSeconds: Math.round(process.uptime()),
      database: { status: 'ok', schemaVersion: migration?.v ?? 0 },
      lastImport: imp ? { at: imp.finished_at, status: imp.status } : null,
    }
  }
  catch {
    setResponseStatus(event, 503)
    return { status: 'error', database: { status: 'unavailable' } }
  }
})
