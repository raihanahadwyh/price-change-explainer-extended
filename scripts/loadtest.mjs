// Capacity test (PR-15): 20 users at once for 60 seconds, each signed in and using their pages.
// Pages (not the AI answer) must respond in under 1 second at the 95th percentile.
//
//   node scripts/loadtest.mjs http://127.0.0.1:3000 <demo password> [seconds] [users]
// Needs a running system set up with the sample data (it uses the demo accounts).
// Writes the result to submission/capacity.md.
import { writeFileSync, mkdirSync } from 'node:fs'

const [base = 'http://127.0.0.1:3000', password, seconds = '60', usersArg = '20'] = process.argv.slice(2)
if (!password) { console.error('Usage: node scripts/loadtest.mjs <base url> <demo password> [seconds] [users]'); process.exit(1) }
const USERS = Number(usersArg)
const until = Date.now() + Number(seconds) * 1000
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)

async function session(email) {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
  if (!res.ok) throw new Error(`login ${email}: ${res.status}`)
  return res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
}

const timings = {}
let errors = 0
const statuses = {}
async function hit(name, cookie, path, opts = {}) {
  const t = performance.now()
  const res = await fetch(base + path, { ...opts, headers: { cookie, 'content-type': 'application/json', ...(opts.headers ?? {}) } })
  await res.arrayBuffer()
  const ms = performance.now() - t
  ;(timings[name] ??= []).push(ms)
  if (!res.ok) { errors++; statuses[res.status] = (statuses[res.status] ?? 0) + 1 }
  return res
}

const roles = ['supplier1', 'supplier2', 'supplier3', 'manager', 'procurement']
const products = []

const cookies = {}
async function user(i) {
  const role = roles[i % roles.length]
  // one sign-in per demo account, shared by its virtual users (the sign-in limit allows 20 attempts per address per 15 min)
  const cookie = cookies[role]
  while (Date.now() < until) {
    if (role.startsWith('supplier')) {
      await hit('page /supplier', cookie, '/supplier')
      await hit('api supplier items', cookie, '/api/supplier/items')
      await hit('api supplier history', cookie, '/api/supplier/submissions')
    }
    else if (role === 'manager') {
      await hit('page /manager', cookie, '/manager')
      await hit('api approval queue', cookie, '/api/manager/submissions?status=all')
    }
    else {
      await hit('page /procurement', cookie, '/procurement')
      const p = products[Math.floor(Math.random() * products.length)]
      await hit('api re-cost product', cookie, `/api/procurement/products/${p}?date=${today}`)
    }
    await new Promise(r => setTimeout(r, 1000 + Math.random() * 1000)) // a person reads the page
  }
}

const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)] }

for (const r of roles) cookies[r] = await session(`${r}@demo.example`)
const pc = cookies.procurement
products.push(...(await (await fetch(`${base}/api/procurement/products`, { headers: { cookie: pc } })).json()).map(p => p.id))

// One real submission, approved, so that the timed AI answer has a reason to explain
const json = (r) => r.json()
const items = await json(await fetch(`${base}/api/supplier/items`, { headers: { cookie: cookies.supplier1 } }))
const item = items.find(i => i.latest)
const sub = await json(await fetch(`${base}/api/supplier/submissions`, { method: 'POST', headers: { cookie: cookies.supplier1, 'content-type': 'application/json' },
  body: JSON.stringify({ materialId: item.id, price: (Number(item.latest.price) * 1.08).toFixed(4), currency: item.latest.currency, priceUnit: item.latest.priceUnit, effectiveDate: today, reason: 'Aluminium ingot price up since June (load test)' }) }))
if (sub.id) await fetch(`${base}/api/manager/submissions/${sub.id}`, { method: 'POST', headers: { cookie: cookies.manager, 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'approved', reasonChecked: true }) })
let explainProduct = products[0]
for (const p of products) {
  const c = await json(await fetch(`${base}/api/procurement/products/${p}?date=${today}`, { headers: { cookie: pc } }))
  if (c.lines.some(l => l.direction !== 'same')) { explainProduct = p; break }
}
console.log(`Running ${USERS} users for ${seconds} s against ${base} ...`)
const started = Date.now()
await Promise.all(Array.from({ length: USERS }, (_, i) => user(i)))
const elapsed = (Date.now() - started) / 1000

// one AI answer, timed (progress is shown in the page; it finishes in 30 s or falls back)
const t = performance.now()
const ex = await (await fetch(`${base}/api/procurement/products/${explainProduct}/explain`, { method: 'POST', headers: { cookie: pc, 'content-type': 'application/json' }, body: JSON.stringify({ date: today }) })).json()
const aiSeconds = (performance.now() - t) / 1000

const all = Object.values(timings).flat()
const rows = Object.entries(timings).map(([k, v]) => `| ${k} | ${v.length} | ${pct(v, 50).toFixed(0)} | ${pct(v, 95).toFixed(0)} | ${Math.max(...v).toFixed(0)} |`)
const p95 = pct(all, 95)
const md = `# Capacity test (PR-15)

Run on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC with \`node scripts/loadtest.mjs\` against the production build
(\`node .output/server/index.mjs\`), sample data, ${USERS} signed-in users at once (suppliers, item manager, procurement)
for ${elapsed.toFixed(0)} seconds, each pausing 1–2 s between pages like a person reading. Each demo account signs in once
and its session is shared by its virtual users, because the sign-in limit (20 attempts per address per 15 minutes) blocks a burst of 20 sign-ins from one test computer.

| Request | Count | p50 (ms) | p95 (ms) | Max (ms) |
| --- | ---: | ---: | ---: | ---: |
${rows.join('\n')}
| **All page and API requests** | **${all.length}** | **${pct(all, 50).toFixed(0)}** | **${p95.toFixed(0)}** | **${Math.max(...all).toFixed(0)}** |

- Requests per second: ${(all.length / elapsed).toFixed(1)}; failed requests: ${errors}${errors ? ` (${JSON.stringify(statuses)})` : ''}
- **95th percentile: ${p95.toFixed(0)} ms, ${p95 < 1000 ? 'under' : 'OVER'} the 1 second target.**
- AI answer: ${aiSeconds.toFixed(1)} s (${ex.usedAi ? `AI used, model ${ex.model}` : `answered without AI: ${ex.fallbackReason}`}). The page shows a progress counter;
  the server stops waiting for the AI after 28 s and answers without it, so the answer always finishes within 30 s.
`
mkdirSync('submission', { recursive: true })
writeFileSync('submission/capacity.md', md)
console.log(md)
process.exit(p95 < 1000 && errors === 0 ? 0 : 1)
