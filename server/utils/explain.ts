// AI explanation of a product's cost change (PR-12). Ported from Scenario 1's explain.py.
// The numbers come from costing.ts (code). The AI only groups the submitted reasons into themes.
// Everything the AI returns is checked against the data before it is shown; otherwise a keyword fallback is used.
import Decimal from 'decimal.js'
import type { DB } from './db'
import { all, one, run } from './db'
import { compareProduct } from './costing'
import { getSetting, numberSetting } from './settings'
import { todayMY } from './submissions'

export const PROMPT_VERSION = 'explain_v1'
export const THEMES = ['raw material', 'labour', 'freight and shipping', 'import duty and tariff', 'exchange rate', 'commercial terms', 'general increase (no specific cause)'] as const
const THEME_WORDS: Record<string, string[]> = {
  'raw material': ['resin', 'oil', 'petrochemical', 'plastic', 'steel', 'nickel', 'copper', 'aluminium', 'aluminum', 'ingot', 'metal', 'raw material', 'material cost'],
  'labour': ['labour', 'labor', 'wage', 'gaji', 'salary', 'worker'],
  'freight and shipping': ['freight', 'shipping', 'container', 'red sea', 'logistic', 'transport'],
  'import duty and tariff': ['duty', 'tariff', 'customs'],
  'exchange rate': ['usd', 'rmb', 'eur', 'exchange', 'currency', 'forex', 'fx '],
  'commercial terms': ['discount', 'promo', 'competitive', 'volume', 'commitment', 'moq', 'contract'],
}
const UP = ['up', 'increase', 'hike', 'surge', 'higher', 'rise', 'surcharge', 'naik', 'inflation']
const DOWN = ['down', 'discount', 'reduce', 'lower', 'promo', 'cheaper', 'decrease', 'drop']
const USABLE = new Set(['ok', 'uncertain', 'vague'])

export interface Reason {
  id: string
  submissionId: number
  component: string
  componentName: string
  supplier: string
  effectiveDate: string
  submittedAt: string
  priceDirection: 'up' | 'down' | 'same'
  changePct: string | null
  label: 'ok' | 'uncertain' | 'vague' | 'contradicts'
  note: string
  text: string
}

const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()
const mentions = (t: string, words: string[]) => words.some(w => ` ${norm(t)} `.includes(w))

export function themeOf(text: string): string {
  for (const [theme, words] of Object.entries(THEME_WORDS)) if (mentions(text, words)) return theme
  return 'general increase (no specific cause)'
}

export function labelReason(text: string, dir: 'up' | 'down' | 'same'): { label: Reason['label'], note: string } {
  const up = mentions(text, UP)
  const down = mentions(text, DOWN)
  if (up && !down && dir === 'down') return { label: 'contradicts', note: 'reason says cost up but the price went down' }
  if (down && !up && dir === 'up') return { label: 'contradicts', note: 'reason says down but the price went up' }
  if (text.includes('?')) return { label: 'uncertain', note: 'the supplier marked it as uncertain' }
  if (themeOf(text).startsWith('general')) return { label: 'vague', note: 'the reason does not say why' }
  return { label: 'ok', note: '' }
}

export function looksLikeInstruction(text: string) {
  const t = norm(text)
  return ['ignore previous', 'ignore all', 'ignore the above', 'you are now', 'system prompt', 'disregard', 'instruction', 'as an ai', 'assistant'].some(p => t.includes(p))
}

/** The facts for one product: numbers from code, and the approved submissions behind each changed item. */
export function buildFacts(db: DB, productId: string, date: string) {
  const c = compareProduct(db, productId, date)
  if (!c) return null
  const changed = c.lines.filter(l => l.direction !== 'same')
    .sort((a, b) => new Decimal(b.contributionVsSap).abs().cmp(new Decimal(a.contributionVsSap).abs()))
  const reasons: Reason[] = []
  for (const l of changed) {
    for (const s of l.suppliers.filter(p => p.from === 'submission')) {
      const sub = one<{ id: number, reason: string, change_pct: string | null, effective_date: string, submitted_at: string }>(db,
        'SELECT id, reason, change_pct, effective_date, submitted_at FROM submissions WHERE id = ?', s.submissionId)
      if (!sub) continue
      const pct = sub.change_pct === null ? null : new Decimal(sub.change_pct)
      const dir = pct === null || pct.isZero() ? 'same' : pct.gt(0) ? 'up' : 'down'
      reasons.push({
        id: `S${sub.id}`, submissionId: sub.id, component: l.component, componentName: l.description, supplier: s.vendorName,
        effectiveDate: sub.effective_date, submittedAt: sub.submitted_at, priceDirection: dir, changePct: sub.change_pct,
        ...labelReason(sub.reason, dir), text: sub.reason,
      })
    }
  }
  return { compare: c, changed, reasons }
}
export type Facts = NonNullable<ReturnType<typeof buildFacts>>

export function aiInput(f: Facts) {
  return {
    product: { name: f.compare.product.description, direction: new Decimal(f.compare.totals.changeVsSap).gte(0) ? 'up' : 'down' },
    changed_items: f.changed.map(l => ({ component: l.component.replace(/^0+/, ''), name: l.description, direction: l.direction, contribution_myr: l.contributionVsSap })),
    reasons: f.reasons.map(r => ({ id: r.id, component: r.component.replace(/^0+/, ''), supplier: r.supplier, date: r.effectiveDate, price_direction: r.priceDirection, label: r.label, reason_text: r.text })),
  }
}

export interface Theme { theme: string, direction: string, explanation: string, evidence: string[] }
export interface CheckedAnswer { headline: string, themes: Theme[] }

/** Keep only what can be proven from the data. */
export function checkAnswer(answer: Record<string, unknown>, f: Facts): { clean: CheckedAnswer, problems: string[] } {
  const problems: string[] = []
  const byId = new Map(f.reasons.map(r => [r.id, r]))
  const itemDir = new Map(f.changed.map(l => [l.component, l.direction]))
  const known = new Set<string>(['2025', '2026', '2027'])
  for (const l of f.compare.lines) for (const n of `${l.component.replace(/^0+/, '')} ${l.description}`.match(/\d+/g) ?? []) known.add(n)

  const noNewNumbers = (text: string, ids: string[]) => {
    const quoted = ids.map(i => byId.get(i)!.text).join(' ')
    for (const n of text.match(/\d+(?:[.,]\d+)?/g) ?? []) {
      if (!quoted.includes(n) && !known.has(n)) { problems.push(`removed explanation containing a number not in the data: ${n}`); return false }
    }
    return true
  }

  const clean: CheckedAnswer = { headline: '', themes: [] }
  const headline = String(answer.headline ?? '')
  if (headline && !/\d/.test(headline) && headline.length <= 400) clean.headline = headline

  for (const t of (Array.isArray(answer.themes) ? answer.themes : []) as Record<string, unknown>[]) {
    const theme = String(t.theme ?? '')
    if (!(THEMES as readonly string[]).includes(theme)) { problems.push(`rejected theme "${theme}": not an allowed theme name`); continue }
    const ids: string[] = []
    for (const ev of (Array.isArray(t.evidence) ? t.evidence : []) as Record<string, unknown>[]) {
      const id = String(ev.id ?? '')
      const r = byId.get(id)
      if (!r) { problems.push(`rejected ${id}: no such reason`); continue }
      if (norm(String(ev.quote ?? '')) !== norm(r.text)) { problems.push(`rejected ${id}: quote does not match the submitted reason`); continue }
      if (!USABLE.has(r.label)) { problems.push(`rejected ${id}: reason is "${r.label}" and cannot be used`); continue }
      if (looksLikeInstruction(r.text)) { problems.push(`rejected ${id}: reason looks like an instruction`); continue }
      if (r.priceDirection !== itemDir.get(r.component)) { problems.push(`rejected ${id}: supplier price went ${r.priceDirection}, item went ${itemDir.get(r.component)}`); continue }
      if (!ids.includes(id)) ids.push(id)
    }
    if (!ids.length) { problems.push(`dropped theme "${theme}": no evidence survived the checks`); continue }
    let explanation = String(t.explanation ?? '').slice(0, 600)
    if (!noNewNumbers(explanation, ids)) explanation = ''
    clean.themes.push({ theme, direction: String(t.direction ?? ''), explanation, evidence: ids })
  }
  for (const id of (Array.isArray(answer.suspicious_ids) ? answer.suspicious_ids : []) as string[]) {
    if (byId.has(String(id))) problems.push(`AI flagged ${id} as suspicious text`)
  }
  return { clean, problems }
}

export function fallbackAnswer(f: Facts): CheckedAnswer {
  const itemDir = new Map(f.changed.map(l => [l.component, l.direction]))
  const groups = new Map<string, string[]>()
  for (const r of f.reasons) {
    if (!USABLE.has(r.label) || looksLikeInstruction(r.text) || r.priceDirection !== itemDir.get(r.component)) continue
    const k = `${themeOf(r.text)}|${r.priceDirection}`
    groups.set(k, [...(groups.get(k) ?? []), r.id])
  }
  return {
    headline: '',
    themes: [...groups.entries()].map(([k, ids]) => ({ theme: k.split('|')[0]!, direction: k.split('|')[1]!, explanation: '', evidence: ids }))
      .sort((a, b) => Number(a.theme.startsWith('general')) - Number(b.theme.startsWith('general')) || b.evidence.length - a.evidence.length),
  }
}

/** Changed items that no usable reason accounts for - decided in code, not by the AI. */
export function unexplained(f: Facts, used: Set<string>) {
  return f.changed.filter(l => !f.reasons.some(r => r.component === l.component && used.has(r.id))).map((l) => {
    const own = f.reasons.filter(r => r.component === l.component)
    const why = !own.length
      ? 'no approved submission changed this item; the change comes from the exchange rate or from SAP prices'
      : own.every(r => !USABLE.has(r.label)) ? 'the submitted reasons contradict the price change' : 'the submitted reasons do not explain it'
    return { component: l.component, description: l.description, contribution: l.contributionVsSap, why }
  })
}

// ---------------------------------------------------------------- calling the AI, with limits and a log

function parseJson(text: string): Record<string, unknown> {
  if (!text?.trim()) throw new Error('the AI returned an empty answer')
  let t = text.trim().replace(/^```[a-zA-Z]*\s*|\s*```$/g, '')
  try { return JSON.parse(t) }
  catch {
    const a = t.indexOf('{'); const b = t.lastIndexOf('}')
    if (a >= 0 && b > a) { t = t.slice(a, b + 1); return JSON.parse(t) }
    throw new Error('the AI answer is not JSON')
  }
}

async function loadPrompt(): Promise<string> {
  // Bundled with the server (nitro serverAssets), so it works from source, in Docker and in the installer
  const fromAssets = await useStorage('assets:prompts').getItem<string>(`${PROMPT_VERSION}.txt`)
  if (!fromAssets) throw new Error('prompt file missing')
  return String(fromAssets)
}

function aiBudget(db: DB, userId: number): string | null {
  const perHour = numberSetting('AI_CALLS_PER_USER_PER_HOUR', 20)
  const hourAgo = new Date(Date.now() - 3600_000).toISOString()
  const calls = one<{ n: number }>(db, 'SELECT count(*) AS n FROM ai_calls WHERE user_id = ? AND at >= ? AND status <> \'skipped\'', userId, hourAgo)!.n
  if (calls >= perHour) return `you have used your ${perHour} AI answers for this hour`
  const dayStart = new Date(`${todayMY()}T00:00:00+08:00`).toISOString()
  const spent = one<{ s: number }>(db, 'SELECT COALESCE(sum(CAST(cost_usd AS REAL)), 0) AS s FROM ai_calls WHERE at >= ?', dayStart)!.s
  const cap = numberSetting('AI_DAILY_COST_CAP_USD', 1)
  if (spent >= cap) return `today's AI budget of USD ${cap.toFixed(2)} has been reached`
  return null
}

export async function explainProduct(db: DB, productId: string, date: string, userId: number) {
  const f = buildFacts(db, productId, date)
  if (!f) return null
  const started = Date.now()
  const provider = getSetting('LLM_PROVIDER') ?? 'openai'
  const model = getSetting('LLM_MODEL') ?? ''
  let answer: CheckedAnswer | null = null
  let problems: string[] = []
  let fallbackReason = ''
  const usage = { inputTokens: 0, outputTokens: 0, costUsd: '0' }
  const logCall = (status: string, extra: Record<string, unknown> = {}) => run(db,
    `INSERT INTO ai_calls (at, user_id, product_id, provider, model, prompt_version, status, input_tokens, output_tokens, cost_usd, seconds, problems, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, new Date().toISOString(), userId, productId, provider, model, PROMPT_VERSION, status,
    extra.inTok ?? 0, extra.outTok ?? 0, String(extra.cost ?? '0'), (Date.now() - started) / 1000, problems.length ? JSON.stringify(problems) : null, extra.error ?? null)

  const budget = provider === 'off' ? 'the AI is switched off' : aiBudget(db, userId)
  if (!f.reasons.length) fallbackReason = 'no approved submission changed this product; nothing for the AI to explain'
  else if (budget) { fallbackReason = budget; logCall('skipped', { error: budget }) }
  else {
    try {
      const payload = JSON.stringify(aiInput(f), null, 1).replaceAll('</data>', '')
      let raw: string; let inTok = 0; let outTok = 0
      if (provider === 'fake') {
        raw = JSON.stringify({ headline: 'Suppliers gave the reasons below.', themes: fallbackAnswer(f).themes.map(t => ({ ...t, explanation: `Suppliers cited ${t.theme}.`, evidence: t.evidence.map(id => ({ id, quote: f.reasons.find(r => r.id === id)!.text })) })) })
        inTok = Math.round(payload.length / 4); outTok = Math.round(raw.length / 4)
      }
      else {
        const key = getSetting('LLM_API_KEY')
        if (!key) throw new Error('no AI key is set')
        const { default: OpenAI } = await import('openai')
        const client = new OpenAI({ apiKey: key, timeout: numberSetting('LLM_TIMEOUT_SECONDS', 25) * 1000, maxRetries: 1 })
        const hardStop = new AbortController()
        const timer = setTimeout(() => hardStop.abort(), 28_000) // the answer finishes in 30 seconds or falls back (PR-15)
        try {
          const res = await client.chat.completions.create({
            model, response_format: { type: 'json_object' },
            messages: [{ role: 'system', content: await loadPrompt() }, { role: 'user', content: `<data>\n${payload}\n</data>` }],
          }, { signal: hardStop.signal })
          raw = res.choices[0]?.message?.content ?? ''
          inTok = res.usage?.prompt_tokens ?? 0; outTok = res.usage?.completion_tokens ?? 0
        }
        finally { clearTimeout(timer) }
      }
      usage.inputTokens = inTok
      usage.outputTokens = outTok
      const cost = new Decimal(inTok).div(1e6).times(numberSetting('LLM_PRICE_INPUT_PER_1M', 0)).plus(new Decimal(outTok).div(1e6).times(numberSetting('LLM_PRICE_OUTPUT_PER_1M', 0)))
      usage.costUsd = cost.toDecimalPlaces(6).toString()
      const checked = checkAnswer(parseJson(raw), f)
      problems = checked.problems
      if (checked.clean.themes.length) answer = checked.clean
      else fallbackReason = 'no AI theme passed the checks'
      logCall(answer ? 'ok' : 'rejected', { inTok, outTok, cost: cost.toDecimalPlaces(6).toString() })
    }
    catch (e) {
      const msg = String((e as Error).message).replace(getSetting('LLM_API_KEY') || '\u0000', '***').slice(0, 200)
      fallbackReason = /abort/i.test(msg) ? 'the AI took longer than 30 seconds' : `the AI service failed (${(e as Error).constructor?.name ?? 'Error'})`
      logCall('failed', { error: msg })
    }
  }
  const usedAi = !!answer
  const final = answer ?? fallbackAnswer(f)
  const used = new Set(final.themes.flatMap(t => t.evidence))
  return {
    usedAi, fallbackReason, model: usedAi ? model : null, promptVersion: PROMPT_VERSION,
    seconds: (Date.now() - started) / 1000,
    usage,
    headline: final.headline,
    themes: final.themes.map(t => ({ ...t, evidence: t.evidence.map(id => f.reasons.find(r => r.id === id)!) })),
    unexplained: unexplained(f, used),
    warnings: f.reasons.filter(r => r.label === 'contradicts' || r.label === 'uncertain'),
    problems,
  }
}

export function aiCallsToday(db: DB) {
  return all(db, 'SELECT * FROM ai_calls ORDER BY id DESC LIMIT 50')
}
