# Cost estimate (Scenario 2)

- **Model:** `gpt-6-luna`, prompt `explain_v1`; 6 AI answers from the evaluation run (`submission/eval_results.json`; each call is also in the `ai_calls` table)
- **Price:** USD 0.10 per 1M input tokens, USD 0.50 per 1M output tokens, from https://developers.openai.com/api/docs/pricing, read on 2026-12-08

| Per question | Average | Smallest | Largest |
| --- | ---: | ---: | ---: |
| Input tokens | 1289 | 1064 | 1583 |
| Output tokens | 775 | 477 | 1031 |
| Seconds | 5.2 | 3.9 | 6.4 |

**One question:** 1289 × 0.10 / 1,000,000 + 775 × 0.50 / 1,000,000 = **USD 0.00052**

Check against the log: these 6 calls cost USD 0.00310 at this price; the system recorded USD 0.00310
(0.0% difference).

| Volume | Questions per month | AI cost per month |
| --- | ---: | ---: |
| Quiet month | 20 | USD 0.0103 |
| Expected | 60 | USD 0.0310 |
| Year-end price round | 240 | USD 0.1239 |

The daily cap (`AI_DAILY_COST_CAP_USD`, default USD 1.00) is far above the expected daily cost, so it only stops a runaway.
Everything except the AI answer (submissions, approvals, re-costing, exports) costs nothing per use.

_Justify the expected volume in your own words: for example 12 products, questions from distributors after each price round,
and how many supplier submissions the item managers handle per month._
