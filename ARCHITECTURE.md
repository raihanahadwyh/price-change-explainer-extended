# Architecture

![Architecture and data flow](docs/architecture.png)

## What comes from the legacy system, and what is new

| From the legacy system (read only, never written to) | New (this system) |
| --- | --- |
| `SAP_EXPORT_BOM.csv`, `SAP_EXPORT_COSTED_BOM.csv`, `SAP_EXPORT_PRICE_CONDITIONS.csv`, `SE16_LFA1/MARA/TCURR.txt` | The system's own SQLite database: accounts, submissions, audit trail, AI call log, and a read-only **copy** of the legacy data |
| `company_files/price_lists/*.xlsx` (4 layouts; used for the 4-decimal prices and the 2027 quotes) | Supplier, item manager, procurement and administration pages (Nuxt) |
| `company_files/Old Product Bom/*.xlsx` (FY2025 costing) | Export file of approved prices for SAP (`SAP-<time>.csv`) |

There is **no connection to the SAP database**. The only link to SAP is the export files in, and a file out that the item
manager enters with ME12.

## The path of one submission (and how SAP stays in step)

| # | Step | Where |
| --- | --- | --- |
| 1 | The supplier signs in and opens **My prices**. The item list comes only from the SAP info records of *this* supplier (`/api/supplier/items`) | `app/pages/supplier.vue`, `server/api/supplier/items.get.ts` |
| 2 | The supplier enters price, currency, price per 1/100/1000, effective date and the **required reason**. The page checks the fields; the server checks them again with zod, checks the item belongs to this supplier, refuses past dates, compares with the supplier's latest price (flag above 30%), and stores it as **pending**. A second pending submission for the same item and date is refused by a unique index | `server/api/supplier/submissions.post.ts`, `server/utils/submissions.ts` |
| 3 | The audit trail records who, what, when, old and new value and the reason. The `audit_log` table has triggers that refuse UPDATE and DELETE | `server/utils/audit.ts`, `server/utils/migrations.ts` |
| 4 | The item manager sees the queue (flagged first), ticks "I have checked the supplier's reason" and approves, or rejects with a note the supplier sees. One transaction; a decided submission cannot be decided again | `app/pages/manager.vue`, `server/utils/submissions.ts` |
| 5 | From its **effective date**, the approved price replaces that supplier's SAP price in every re-costing | `server/utils/costing.ts` |
| 6 | **Export new approved prices** writes the CSV (vendor, material, price, currency, price unit, valid from, reason, submission, approver) and marks those submissions exported | `server/api/manager/exports.post.ts` |
| 7 | The item manager enters the rows in SAP (ME12). The next SAP export and **Import again** bring SAP's prices back in; re-costing without submissions then matches SAP again, and the procurement page shows them agreeing | `server/utils/import/run.ts` |
| 8 | Procurement opens a product: last year's cost (Old Product Bom), SAP today, re-costed with approved prices, items up and down and their contribution; **Explain** asks the AI to group the submitted reasons; every reason links to its submission (supplier and date) | `app/pages/procurement.vue`, `server/utils/explain.ts` |

## How SAP costs a BOM (and the check that we reproduce it)

Worked out from CS03 and the exports: the unit cost of an item is the **plain average over all suppliers with a price valid on
the costing date of (price ÷ price unit) × latest exchange rate on or before that date**. The SAP export prints prices rounded
to 2 decimals, while the Excel price lists keep 4; the import uses the Excel price only when it rounds to SAP's price
(otherwise SAP's, and the difference is reported). With that, re-costing without submissions reproduces SAP's unit cost for
**48 of 48 items** and SAP's material cost of all 12 products. This is checked after every import (shown on the
Administration and setup pages) and in `test/costing.test.ts`.

## Where the AI is called, what it gets, how the answer is checked

- **Server only:** `explainProduct()` in `server/utils/explain.ts`, from `POST /api/procurement/products/:id/explain`. The key
  never leaves the server.
- **Sent:** the product name and direction; the changed items (number, name, direction, contribution); for each approved submission
  behind them: id, item, supplier company, date, price direction, a label set by code (ok / vague / uncertain / contradicts), and
  the reason text inside a JSON `<data>` block marked as untrusted. Not sent: people's names or emails, prices, the key.
- **Limits:** per-user calls per hour, a daily cost cap, a timeout with one retry and a hard stop at 28 s; then the answer is
  made without AI (keyword grouping) with the reason shown. Prompt versioned in `prompts/explain_v1.txt`; every call logged in `ai_calls`.
- **Checked before showing:** the theme must be on the list; each cited id must exist; the quote must equal the submitted reason;
  contradicting and instruction-like reasons are refused; the supplier's price must have moved the same way as the item; numbers
  the AI adds are removed. Items no reason explains are listed by code, not by the AI.

## Protection points

| Risk | Protection | Where |
| --- | --- | --- |
| A supplier reading or changing another supplier's data | Every route reads the signed-in user from the database and checks the role; supplier queries are filtered by the user's own supplier; tested in `e2e/journey.spec.ts` and `test/workflow.test.ts` | `server/utils/auth.ts`, `server/api/supplier/*` |
| Password guessing | bcrypt (cost 12); 5 wrong passwords lock the account for 15 minutes; 20 sign-in attempts per address per 15 minutes; same response time for unknown emails | `server/api/auth/login.post.ts` |
| Session theft | httpOnly, sameSite=strict cookie, sealed with `NUXT_APP_SECRET`; `secure` when served over HTTPS (`NUXT_SESSION_COOKIE_SECURE`) | `nuxt.config.ts` |
| Bad input | zod schemas on every route; request size limit 100 kB; Vue escapes all output; no raw HTML; CSV export neutralises formulas | `server/utils/submissions.ts`, `nuxt.config.ts` |
| Browser attacks | Content security policy with nonces, `X-Frame-Options: DENY`, `nosniff`, no referrer | `nuxt.config.ts` (nuxt-security) |
| API flooding | 6000 requests per minute per address (counting the calls a page makes), stricter limits for sign-in and AI | `nuxt.config.ts`, `server/utils/explain.ts` |
| Supplier text steering the AI | Data block marked untrusted, instruction-like text refused, every quote checked | `prompts/explain_v1.txt`, `server/utils/explain.ts` |
| First-run setup abused | Answers only from 127.0.0.1 and only until setup is complete; writes only the settings file and the database | `server/utils/setupGuard.ts` |
| Secrets | Key in `.env` (git-ignored) or `%APPDATA%\PriceChangeExplainerExtended\settings.json`; never sent to the browser or logged | `server/utils/settings.ts`, `server/utils/log.ts` |

## The three ways to run it

| | From source (developers) | Docker (server, PR-1) | Windows installer (one computer) |
| --- | --- | --- | --- |
| Start | `npm run dev` or `npm run build && npm start` | `docker compose up -d` | Start menu shortcut → `launcher.mjs` |
| Runtime | Your Node.js 22 | `node:22-bookworm-slim` image | Bundled `node.exe` |
| Settings | `.env` | `.env` via `env_file` | First-run screen → `%APPDATA%\PriceChangeExplainerExtended\settings.json` |
| Database | `./.data/pce.sqlite` | `pce-data` volume, `/data/pce.sqlite` | `%APPDATA%\PriceChangeExplainerExtended\pce.sqlite` |
| Legacy files | `EXPORTS_DIR`, `COMPANY_FILES_DIR` | Mounted read only at `/legacy/*` | Chosen in the first-run screen, or the built-in sample |
| First administrator | First-run screen | `node scripts/create-admin.mjs` | First-run screen |
| Address | http://localhost:3000 | http://127.0.0.1:3000 (TLS proxy in front for others) | http://127.0.0.1:3000 or the next free port |
