// Evaluation (Part F): enters the test submissions of submission/test_set.json, approves them, asks for the
// explanation of each product with one or more models, and scores the answers. Writes submission/evaluation.md.
//
// Run on a FRESH system (new data folder), set up with the admin account given here and a real AI key:
//   node scripts/evaluate.mjs http://127.0.0.1:3000 admin@example.com "<admin password>" gpt-6-luna,gpt-4.1-mini
// The models must be usable with the saved key (the script switches the model through Administration > AI settings).
import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const [base, adminEmail, adminPassword, modelsArg] = process.argv.slice(2)
if (!modelsArg) { console.error('Usage: node scripts/evaluate.mjs <base url> <admin email> <admin password> <model1,model2>'); process.exit(1) }
const ts = JSON.parse(readFileSync('submission/test_set.json', 'utf8'))
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
const pw = 'Eval-' + randomBytes(6).toString('hex') + '-9'

function client() {
  let cookie = ''
  return async (path, opts = {}) => {
    const res = await fetch(base + path, { ...opts, headers: { 'content-type': 'application/json', cookie }, body: opts.body ? JSON.stringify(opts.body) : undefined })
    const sc = res.headers.getSetCookie?.() ?? []
    if (sc.length) cookie = sc.map(c => c.split(';')[0]).join('; ')
    const t = await res.text()
    let data; try { data = JSON.parse(t) } catch { data = t }
    if (!res.ok && !opts.allowFail) throw new Error(`${opts.method ?? 'GET'} ${path}: ${res.status} ${data?.statusMessage ?? ''}`)
    return data
  }
}

const admin = client()
await admin('/api/auth/login', { method: 'POST', body: { email: adminEmail, password: adminPassword } })
const as = async (email, role, vendorId) => {
  await admin('/api/admin/users', { method: 'POST', body: { name: email, email, role, vendorId: vendorId ?? null, password: pw } })
  const c = client()
  await c('/api/auth/login', { method: 'POST', body: { email, password: pw } })
  return c
}
const stamp = Date.now().toString(36)
const manager = await as(`eval-manager-${stamp}@eval.example`, 'item_manager')
const suppliers = {}
const madeIds = {}
for (const s of ts.submissions) {
  suppliers[s.vendor] ??= await as(`eval-${s.vendor}-${stamp}@eval.example`, 'supplier', s.vendor)
  const items = await suppliers[s.vendor]('/api/supplier/items')
  const item = items.find(i => i.id === s.material)
  if (!item?.latest) { console.log(`skip ${s.id}: item not supplied in this data`); continue }
  const price = (Number(item.latest.price) * s.priceFactor).toFixed(4)
  const r = await suppliers[s.vendor]('/api/supplier/submissions', { method: 'POST', body: { materialId: s.material, price, currency: item.latest.currency, priceUnit: item.latest.priceUnit, effectiveDate: today, reason: s.reason } })
  await manager(`/api/manager/submissions/${r.id}`, { method: 'POST', body: { decision: 'approved', reasonChecked: true } })
  madeIds[`S${r.id}`] = s
}
console.log(`entered and approved ${Object.keys(madeIds).length} submissions`)

const pro = admin // administrators can use the procurement page
const results = []
for (const model of modelsArg.split(',')) {
  const set = await admin('/api/admin/settings', { method: 'POST', body: { model } })
  console.log(`model ${model}: ${set.message}`)
  for (const q of ts.questions) {
    const cmp = await pro(`/api/procurement/products/${q.product}?date=${today}`, { allowFail: true })
    if (!cmp?.lines) { results.push({ model, ...q, skipped: 'product not in the loaded data' }); continue }
    const items = new Set(cmp.lines.map(l => l.component))
    const expected = Object.entries(madeIds).filter(([, s]) => items.has(s.material))
    const t = Date.now()
    const a = await pro(`/api/procurement/products/${q.product}/explain`, { method: 'POST', body: { date: today } })
    const cited = new Set(a.themes.flatMap(th => th.evidence.map(e => e.id)))
    const must = expected.filter(([, s]) => s.expect === 'cite')
    const banned = expected.filter(([, s]) => s.expect === 'not')
    const text = JSON.stringify(a).toLowerCase()
    const madeUp = [...cited].filter(id => !madeIds[id] || madeIds[id].expect === 'not').length + ts.mustNotAppear.filter(w => text.includes(w)).length
    const contradictionShown = banned.filter(([, s]) => s.why.startsWith('contradiction')).every(([id]) => a.warnings.some(w => w.id === id))
    results.push({
      model, ...q, usedAi: a.usedAi, fallbackReason: a.fallbackReason, seconds: (Date.now() - t) / 1000, usage: a.usage,
      found: must.filter(([id]) => cited.has(id)).length, expectedCount: must.length,
      missed: must.filter(([id]) => !cited.has(id)).map(([id, s]) => `${id} "${s.reason}"`),
      madeUp, bannedCited: banned.filter(([id]) => cited.has(id)).map(([id, s]) => `${id} ${s.why}`),
      contradictionShown, checkerRemoved: a.problems.filter(p => /^(rejected|removed|dropped)/.test(p)), suspicious: a.problems.filter(p => p.includes('suspicious')),
      headline: a.headline, themes: a.themes.map(th => `${th.theme} (${th.direction}): ${th.evidence.map(e => e.id).join(', ')}`), unexplained: a.unexplained.map(u => u.description),
    })
    const r = results.at(-1)
    console.log(`${model} ${q.id}: found ${r.found}/${r.expectedCount}, made up ${r.madeUp}, checker removed ${r.checkerRemoved.length}, ${r.seconds}s${r.usedAi ? '' : ' [no AI: ' + r.fallbackReason + ']'}`)
  }
}
writeFileSync('submission/eval_results.json', JSON.stringify({ at: new Date().toISOString(), submissions: madeIds, results }, null, 1))

const L = []
const w = s => L.push(s)
w('# Evaluation (Scenario 2)\n')
w(`Run ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC with \`scripts/evaluate.mjs\`; prompt \`explain_v1\`; models ${modelsArg.split(',').map(m => '`' + m + '`').join(', ')}. Raw results: \`submission/eval_results.json\`; every AI call is also in the \`ai_calls\` table of the database.\n`)
if (!ts.verified_by_hand) w('> **The expected outcomes in `submission/test_set.json` are not yet marked as checked by hand.**\n')
w('## Test set\n')
w('| Submission | Item | Reason as typed | Expected |\n| --- | --- | --- | --- |')
for (const [id, s] of Object.entries(madeIds)) w(`| ${id} (${s.id}) | ${s.material.replace(/^0+/, '')} | ${s.reason.replace(/\|/g, '/')} | ${s.expect}: ${s.why} |`)
w('\n## Results by model\n')
w('| Model | Set | AI used | Reasons found | Made up (final answer) | Contradictions shown as warnings | Removed by checker | Avg time (s) | Avg tokens in / out | Cost per question (USD) |')
w('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for (const m of modelsArg.split(',')) for (const st of ['built_with', 'held_out', 'all']) {
  const rs = results.filter(r => r.model === m && !r.skipped && (st === 'all' || r.set === st))
  if (!rs.length) continue
  const n = rs.length
  const sum = k => rs.reduce((s, r) => s + (typeof k === 'function' ? k(r) : r[k]), 0)
  w(`| \`${m}\` | ${st} | ${sum(r => (r.usedAi ? 1 : 0))}/${n} | ${sum('found')}/${sum('expectedCount')} | ${sum('madeUp')} | ${sum(r => (r.contradictionShown ? 1 : 0))}/${n} | ${sum(r => r.checkerRemoved.length)} | ${(sum('seconds') / n).toFixed(1)} | ${(sum(r => r.usage.inputTokens) / n).toFixed(0)} / ${(sum(r => r.usage.outputTokens) / n).toFixed(0)} | ${(sum(r => Number(r.usage.costUsd)) / n).toFixed(5)} |`)
}
const skipped = results.filter(r => r.skipped)
if (skipped.length) w(`\nSkipped (not in the loaded data): ${[...new Set(skipped.map(r => r.id))].join(', ')}. Load the full legacy files to run the held-out questions.`)
w('\n## Per question\n')
for (const r of results.filter(r => !r.skipped)) {
  w(`### ${r.id} (${r.set}) - \`${r.model}\``)
  w(`- Found ${r.found}/${r.expectedCount}; made up ${r.madeUp}; ${r.seconds.toFixed(1)} s${r.usedAi ? '' : `; **answered without AI** (${r.fallbackReason})`}`)
  if (r.headline) w(`- Summary: ${r.headline}`)
  for (const t of r.themes) w(`- Theme: ${t}`)
  for (const x of r.missed) w(`- Missed: ${x}`)
  for (const x of r.bannedCited) w(`- **Wrongly used:** ${x}`)
  for (const x of r.checkerRemoved) w(`- Removed by checker: ${x}`)
  for (const x of r.suspicious) w(`- ${x}`)
  if (r.unexplained.length) w(`- Shown as unexplained: ${r.unexplained.join(', ')}`)
  w('')
}
w('## Errors explained\n\n_Write this yourself: why each miss or removed item happened, and what you would change._\n')
w('## Models compared\n\n_Write this yourself: accuracy, checker interventions, speed, cost, and which model you chose._\n')
writeFileSync('submission/evaluation.md', L.join('\n'))
console.log('wrote submission/evaluation.md')
