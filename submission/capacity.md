# Capacity test (PR-15)

Run on 2026-12-08 01:59 UTC with `node scripts/loadtest.mjs` against the production build
(`node .output/server/index.mjs`), sample data, 20 signed-in users at once (suppliers, item manager, procurement)
for 60 seconds, each pausing 1–2 s between pages like a person reading. Each demo account signs in once
and its session is shared by its virtual users, because the sign-in limit (20 attempts per address per 15 minutes) blocks a burst of 20 sign-ins from one test computer.

| Request | Count | p50 (ms) | p95 (ms) | Max (ms) |
| --- | ---: | ---: | ---: | ---: |
| page /supplier | 465 | 11 | 36 | 293 |
| page /manager | 159 | 10 | 42 | 296 |
| page /procurement | 155 | 17 | 40 | 319 |
| api supplier items | 465 | 2 | 10 | 62 |
| api approval queue | 159 | 2 | 8 | 48 |
| api re-cost product | 155 | 6 | 14 | 49 |
| api supplier history | 465 | 2 | 10 | 45 |
| **All page and API requests** | **2023** | **5** | **27** | **319** |

- Requests per second: 33.7; failed requests: 0
- **95th percentile: 27 ms, under the 1 second target.**
- AI answer: 0.0 s (AI used, model fake). The page shows a progress counter;
  the server stops waiting for the AI after 28 s and answers without it, so the answer always finishes within 30 s.
