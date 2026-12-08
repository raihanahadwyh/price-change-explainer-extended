// Writes the AI call log (ai_calls table) to logs/ai_calls.jsonl, one call per line.
// No keys, prompts, answers or user IDs are written. Run with the server stopped or running:
//   node scripts/export-ai-log.mjs            (uses .data/pce.sqlite, or DATA_DIR if set)
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const dataDir = process.env.DATA_DIR || '.data'
const file = join(dataDir, 'pce.sqlite')
if (!existsSync(file)) { console.error(`No database at ${file}`); process.exit(1) }

const db = new DatabaseSync(file, { readOnly: true })
const rows = db.prepare(`SELECT at, product_id, provider, model, prompt_version, status, input_tokens, output_tokens,
  cost_usd, seconds, problems, error FROM ai_calls ORDER BY id`).all()
db.close()

mkdirSync('logs', { recursive: true })
writeFileSync('logs/ai_calls.jsonl', rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''))
const cost = rows.reduce((s, r) => s + Number(r.cost_usd), 0)
console.log(`wrote logs/ai_calls.jsonl: ${rows.length} calls, USD ${cost.toFixed(5)} in total`)
