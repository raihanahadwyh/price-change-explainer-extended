// Start-up: open the database (migrations run here), log where everything is, and log every request.
// Shutdown: close the database cleanly (PR-2).
import { useDb, setDb, dbFile } from '../utils/db'
import { dataDir } from '../utils/settings'
import { log } from '../utils/log'

export default defineNitroPlugin((nitro) => {
  useDb()
  log('info', 'started', { dataDir: dataDir(), database: dbFile(), node: process.version })

  nitro.hooks.hook('afterResponse', (event) => {
    if (!event.path.startsWith('/api/')) return
    log('info', 'request', {
      requestId: event.context.requestId,
      method: event.method,
      path: event.path.split('?')[0],
      status: getResponseStatus(event),
      ms: Date.now() - (event.context.startedAt ?? Date.now()),
      userId: event.context.user?.id ?? null,
    })
  })

  nitro.hooks.hook('error', (error, { event }) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (status >= 500) log('error', 'request failed', { requestId: event?.context.requestId, path: event?.path, error: error.message })
  })

  nitro.hooks.hook('close', () => {
    setDb(null)
    log('info', 'stopped')
  })
})
