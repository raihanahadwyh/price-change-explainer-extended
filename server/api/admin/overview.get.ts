// GET /api/admin/overview - import state, issues found in the files, recent audit entries and AI use.
import { useDb, all, one } from '../../utils/db'
import { requireUser } from '../../utils/auth'
import { lastImport } from '../../utils/import/run'
import { getSetting, maskedKey, dataFolders } from '../../utils/settings'
import { todayMY } from '../../utils/submissions'

export default defineEventHandler(async (event) => {
  await requireUser(event, ['admin'])
  const db = useDb()
  const imp = lastImport(db)
  const dayStart = new Date(`${todayMY()}T00:00:00+08:00`).toISOString()
  return {
    import: imp ? { ...imp, summary: (() => { try { return JSON.parse(imp.summary) } catch { return imp.summary } })() } : null,
    issues: imp ? all(db, 'SELECT kind, detail, source FROM import_issues WHERE run_id = ? ORDER BY kind', imp.id) : [],
    audit: all(db, 'SELECT id, at, user_email AS userEmail, action, entity, entity_id AS entityId, reason FROM audit_log ORDER BY id DESC LIMIT 100'),
    ai: {
      model: getSetting('LLM_MODEL'), key: maskedKey(), provider: getSetting('LLM_PROVIDER'),
      callsToday: one<{ n: number }>(db, 'SELECT count(*) AS n FROM ai_calls WHERE at >= ?', dayStart)!.n,
      costToday: one<{ s: number }>(db, 'SELECT COALESCE(sum(CAST(cost_usd AS REAL)), 0) AS s FROM ai_calls WHERE at >= ?', dayStart)!.s,
      dailyCap: getSetting('AI_DAILY_COST_CAP_USD'),
    },
    data: dataFolders(),
  }
})
