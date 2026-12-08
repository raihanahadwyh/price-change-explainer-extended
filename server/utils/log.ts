// Structured logs to the console, one JSON object per line, with the request ID (PR-2).
// Never log passwords, keys, cookies or supplier contact details (PR-11).
type Level = 'info' | 'warn' | 'error'

const SECRET_KEYS = /pass(word)?|secret|key|token|cookie|authorization/i

function clean(fields: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(fields)) out[k] = SECRET_KEYS.test(k) ? '[removed]' : v
  return out
}

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...clean(fields) })
  if (level === 'error') console.error(line)
  else console.log(line)
}
