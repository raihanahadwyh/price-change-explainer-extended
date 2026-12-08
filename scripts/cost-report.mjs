// Cost estimate from the evaluation run (real token counts from the AI service), written to submission/cost_estimate.md.
//   node scripts/cost-report.mjs gpt-6-luna 0.10 0.50 2026-12-08 [questions per month]
// Prices: USD per 1M input / output tokens from https://developers.openai.com/api/docs/pricing, read on the given date.
import { readFileSync, writeFileSync } from 'node:fs'

const [model, pin, pout, date, perMonth = '60'] = process.argv.slice(2)
if (!date) { console.error('Usage: node scripts/cost-report.mjs <model> <usd per 1M input> <usd per 1M output> <date read> [questions per month]'); process.exit(1) }
const { results } = JSON.parse(readFileSync('submission/eval_results.json', 'utf8'))
const rs = results.filter(r => r.model === model && !r.skipped && r.usedAi)
if (!rs.length) { console.error(`No AI answers for ${model} in submission/eval_results.json`); process.exit(1) }
const avg = k => rs.reduce((s, r) => s + k(r), 0) / rs.length
const tin = avg(r => r.usage.inputTokens); const tout = avg(r => r.usage.outputTokens)
const per = tin / 1e6 * Number(pin) + tout / 1e6 * Number(pout)
const logged = rs.reduce((s, r) => s + Number(r.usage.costUsd), 0)
const computed = rs.reduce((s, r) => s + r.usage.inputTokens / 1e6 * Number(pin) + r.usage.outputTokens / 1e6 * Number(pout), 0)
const n = Number(perMonth)
const md = `# Cost estimate (Scenario 2)

- **Model:** \`${model}\`, prompt \`explain_v1\`; ${rs.length} AI answers from the evaluation run (\`submission/eval_results.json\`; each call is also in the \`ai_calls\` table)
- **Price:** USD ${Number(pin).toFixed(2)} per 1M input tokens, USD ${Number(pout).toFixed(2)} per 1M output tokens, from https://developers.openai.com/api/docs/pricing, read on ${date}

| Per question | Average | Smallest | Largest |
| --- | ---: | ---: | ---: |
| Input tokens | ${tin.toFixed(0)} | ${Math.min(...rs.map(r => r.usage.inputTokens))} | ${Math.max(...rs.map(r => r.usage.inputTokens))} |
| Output tokens | ${tout.toFixed(0)} | ${Math.min(...rs.map(r => r.usage.outputTokens))} | ${Math.max(...rs.map(r => r.usage.outputTokens))} |
| Seconds | ${avg(r => r.seconds).toFixed(1)} | ${Math.min(...rs.map(r => r.seconds)).toFixed(1)} | ${Math.max(...rs.map(r => r.seconds)).toFixed(1)} |

**One question:** ${tin.toFixed(0)} × ${pin} / 1,000,000 + ${tout.toFixed(0)} × ${pout} / 1,000,000 = **USD ${per.toFixed(5)}**

Check against the log: these ${rs.length} calls cost USD ${computed.toFixed(5)} at this price; the system recorded USD ${logged.toFixed(5)}
(${computed ? (Math.abs(computed - logged) / computed * 100).toFixed(1) : '0'}% difference).

| Volume | Questions per month | AI cost per month |
| --- | ---: | ---: |
| Quiet month | ${Math.round(n / 3)} | USD ${(per * n / 3).toFixed(4)} |
| Expected | ${n} | USD ${(per * n).toFixed(4)} |
| Year-end price round | ${n * 4} | USD ${(per * n * 4).toFixed(4)} |

The daily cap (\`AI_DAILY_COST_CAP_USD\`, default USD 1.00) is far above the expected daily cost, so it only stops a runaway.
Everything except the AI answer (submissions, approvals, re-costing, exports) costs nothing per use.

_Justify the expected volume in your own words: for example 12 products, questions from distributors after each price round,
and how many supplier submissions the item managers handle per month._
`
writeFileSync('submission/cost_estimate.md', md)
console.log(md)
