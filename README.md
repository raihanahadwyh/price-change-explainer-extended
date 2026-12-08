# Price Change Explainer Extended

**Suppliers submit their new prices with a reason; the item manager approves them; procurement sees why a product's cost
changed.** A complete web system for Randicor Epic Sdn Bhd: suppliers sign in and submit a new price with a required reason,
the item manager approves or rejects it and exports the approved prices for SAP, and procurement sees any product re-costed
with the approved prices, compared with SAP today and with last year, with an AI answer that groups the suppliers' reasons
and traces every reason to its submission.

By **RAIHANAH ADAWIYAH BINTI SHAHARUDDIN** · Capstone 1, Scenario 2 · Licence: [MIT](LICENSE)

> ## Which scenario fits you?
> This is **Scenario 2**: a new supplier price submission system that the company has to roll out and adopt.
> If your company is **not ready to change how it works**, go to
> [Price change explainer](https://github.com/raihanahadwyh/price-change-explainer) (Scenario 1).

## Demo video

<!-- Drag your .mp4 (3 minutes or less, under 10 MB) into this README on GitHub; the link it creates goes here. -->



https://github.com/user-attachments/assets/e1d3f1ed-7071-4d24-af92-ceb162c41e43


## Who uses it

| Role | Does |
| --- | --- |
| **Supplier** | Signs in, sees only its own items and latest prices, submits a new price (price, currency, per 1/100/1000, effective date, **required reason**), sees the status of each submission and the item manager's note |
| **Item manager** | Works through the approval queue (changes above 30% flagged first), confirms the reason was checked, approves or rejects with a note, exports approved prices as a file for SAP |
| **Procurement** | Chooses a product and a date: last year's cost, SAP today, the cost with approved prices, which items went up or down and by how much, and **Explain**: the reasons grouped by theme, each linked to its submission (supplier and date) |
| **Administrator** | Creates and disables accounts, runs the import of the legacy files again, changes the AI key or model, reads the audit trail |

It never connects to the SAP database: it reads the files SAP exports, and gives back a file of approved prices for the item
manager to enter in SAP (ME12).

## Install and use (Windows, no programming needed)

1. **Download** `PriceChangeExplainerExtended-Setup-1.0.0.exe` from the
   [Releases page](https://github.com/raihanahadwyh/price-change-explainer-extended/releases/latest).
2. **Run it.** Windows may say *"Windows protected your PC"* because the installer is not code-signed: click **More info**,
   then **Run anyway**. No administrator rights are needed.
3. **Open** *Price Change Explainer Extended* from the Start menu or the desktop. A black window shows the address
   (**closing it stops the system**) and your browser opens.
4. **First time only:** paste your OpenAI key and press **Test key**; press **Use sample data** or choose the SAP export folder
   and the company files folder (the screen says what it found); create the **first administrator** (your name, email and a
   password of your choice; there is no default password); press **Save and start**.
5. **Use it:** sign in. With the sample data, demonstration accounts are created and listed on the screen (sample mode only):

   | Email | Role |
   | --- | --- |
   | `supplier1@demo.example`, `supplier2@demo.example`, `supplier3@demo.example` | Suppliers (three different suppliers) |
   | `manager@demo.example` | Item manager |
   | `procurement@demo.example` | Procurement |

   Password for all demo accounts: `Demo-2026-sample` (shown on the setup screen). A normal installation has no demo accounts.

**Try this:** sign in as `supplier1`, submit a new price for an item with a reason; sign in as `manager`, tick "I have checked
the supplier's reason" and approve, then export; sign in as `procurement`, choose the product that uses the item and press
**Explain the change**.

**On a server for the whole team (Docker):** see [docs/runbook.md](docs/runbook.md): `docker compose up -d` and
`node scripts/create-admin.mjs`.

### Your key, your cost

The key is yours, kept only on the computer or server running the system, never sent to the browser. One explanation costs
about **USD 0.003** with the default model gpt-6-luna; see [submission/cost_estimate.md](submission/cost_estimate.md). A daily
cap (default USD 1.00) and a limit of 20 answers per user per hour stop runaway costs. Without a key, or if the AI fails, the
full comparison and all quoted reasons are still shown, grouped by keyword.

### Where your data lives

| What | Where |
| --- | --- |
| Settings and your key | `%APPDATA%\PriceChangeExplainerExtended\settings.json` (this computer only; the page only shows the last 4 characters) |
| Database (accounts, submissions, audit trail) and backups | `%APPDATA%\PriceChangeExplainerExtended\pce.sqlite` and `\backups` |
| SAP exports and company Excel files | Where you keep them; read only, never changed |
| Program and sample data | `%LOCALAPPDATA%\Programs\PriceChangeExplainerExtended` (sample data read only) |

**Uninstall:** Windows Settings → Apps → *Price Change Explainer Extended* → Uninstall. It asks *"Also remove my data?"*
(default **No**).

### Troubleshooting

| Problem | What to do |
| --- | --- |
| The page does not open | The black window shows the address (for example `http://127.0.0.1:3000`): type it into the browser |
| Key rejected / "AI not used" | The reason is shown. Administrator: **Administration → AI settings**, paste a working key, **Test and save** |
| "Too many wrong passwords" | Wait 15 minutes, or ask the administrator to **Unlock** the account |
| A supplier cannot find an item | Suppliers only see items SAP lists for them; a new item or supplier must first be set up in SAP and imported again |
| Setup says a folder is wrong | The SAP folder must contain the six export files; the company folder must contain `price_lists` and `Old Product Bom` |
| Port in use | Nothing to do: the next free port is used and shown in the black window |

More in the [runbook](docs/runbook.md) (backup, restore, logs, what to do when the AI or the database is down).

## Time saved

**A procurement question** ("why did the Air Fryer 4L go up?"), for a product of about 18 items:

| Step | Before (minutes) | After (minutes) |
| --- | ---: | ---: |
| Find the product's current costing in SAP and last year's sheet, line the items up | 15 | 0 |
| Compare unit costs and work out how much each changed item adds | 15 | 0 |
| Find each changed item's price list and each supplier's remark (~16 items × 3 min) | 45 | 0 |
| Spot missing, unclear and contradicting reasons | 15 | 0 (flagged) |
| Open the product, press Explain, read the answer and check the flagged items | 0 | 6 |
| Write the reply | 15 | 5 |
| **Total** | **105** | **11** |

**The item manager, per supplier price change** (the extra work this system changes):

| Step | Before (minutes) | After (minutes) |
| --- | ---: | ---: |
| Read the supplier's email or quotation and find the reason (often missing: chase the supplier) | 5 | 0 (the reason is required in the form) |
| Type the price and remark into the item's Excel price list | 3 | 0 |
| Check the change against the previous price | 2 | 0.5 (shown, >30% flagged) |
| Approve | 0 | 0.5 |
| Enter in SAP (ME12) | 3 | 3 (from the export file) |
| **Total** | **13** | **4** |

**Saved: about 94 minutes per procurement question (90%) and 9 minutes per price change (69%).** Assumptions: "before" times
are estimates of the manual process in the brief (Scenario 1 measured the same procurement steps); the "after" times are
MEASURE AND REPLACE: time yourself on the installed system (stopwatch, 3 runs) and write your averages here.

## Results in short

- **Re-costing reproduces SAP:** 48 of 48 items and all 12 products, checked after every import.
- **Capacity (PR-15):** 20 users at once for 60 s, 0 failed requests, 95th percentile 27 ms ([submission/capacity.md](submission/capacity.md)).
- **Backup and restore (PR-5):** a submission made before the backup is back after a restore ([submission/backup_restore.md](submission/backup_restore.md)).
- **Tests:** 38 unit and workflow tests and a 5-step end-to-end browser test, run with lint, type check, `npm audit` and the
  Docker build in GitHub Actions on every push.
- **AI evaluation:** [submission/evaluation.md](submission/evaluation.md): 12 test submissions (including a contradiction, a vague
  and an uncertain reason, and a prompt injection) on 6 products, 3 of them kept unseen while building; two models compared.

## Production readiness (PR-1 to PR-17)

| ID | How it is met | Evidence |
| --- | --- | --- |
| PR-1 Deployment | Production build (`npm run build`, `node .output/server/index.mjs`); `Dockerfile` + `docker compose up -d`; settings from environment variables; Node.js 22 | `Dockerfile`, `docker-compose.yml`, `.env.example`, CI builds the image |
| PR-2 Health and logs | `/api/health` (app and database); JSON logs with request ID (`X-Request-Id` header); clean start and stop (database closed, SIGTERM) | `server/api/health.get.ts`, `server/plugins/start.ts` |
| PR-3 Data | SQLite with numbered migrations; data on a volume / in the data folder survives restarts; prices as exact decimal text with currency and price unit; dates are Malaysian calendar dates (UTC+08:00) | `server/utils/migrations.ts`, `test/costing.test.ts` |
| PR-4 Audit trail | Logins, failed logins, lockouts, submissions, approvals, rejections, price changes, exports, account and settings changes: who, what, when, old and new value, reason; triggers refuse UPDATE and DELETE | `server/utils/audit.ts`, `test/workflow.test.ts` |
| PR-5 Backup | `npm run backup` (consistent copy while running), `npm run restore`; tested | `scripts/db-tools.mjs`, `test/backup.test.ts`, `submission/backup_restore.md` |
| PR-6 Accounts | 4 roles; bcrypt; httpOnly sameSite=strict cookie, secure over HTTPS; lockout after 5 failures; administrator creates and disables accounts; no default passwords (demo accounts only in sample mode) | `server/utils/auth.ts`, `server/api/auth/login.post.ts`, `app/pages/admin.vue` |
| PR-7 Access control | Every route checks the signed-in user and role on the server; suppliers only ever get their own data, also when calling the API directly | `requireUser()` in every route; `e2e/journey.spec.ts` |
| PR-8 Workflow | pending → approved / rejected (with reason) → in effect from its date; double submissions refused; >30% flagged; suppliers see status | `server/utils/submissions.ts`, `test/workflow.test.ts` |
| PR-9 Legacy link | Re-runnable read-only import with control totals; approved prices exported as a file for SAP ME12; unknown suppliers and items flagged, not dropped | `server/utils/import/*`, `server/api/manager/exports.*` |
| PR-10 Validation | zod on every route, output encoded by Vue, CSV formulas neutralised, 100 kB request limit | `server/utils/submissions.ts`, `nuxt.config.ts` |
| PR-11 Hardening | CSP with nonces, no framing, no sniffing; rate limits; no secrets or personal data in logs or browser; `npm audit --omit=dev` shows no high or critical issue | `nuxt.config.ts`, CI step |
| PR-12 AI controls | Server only, timeout + retry, hard stop and fallback, per-user limit, daily cost cap, versioned prompt, only needed fields, every reason checked, every call logged | `server/utils/explain.ts`, `test/explain.test.ts` |
| PR-13 Tests and CI | Re-costing, price validation, roles, approval flow, end-to-end journey; `npm test`; GitHub Actions: lint, type check, tests, build | `test/`, `e2e/`, `.github/workflows/ci.yml` |
| PR-14 Usability | Responsive layout (phone and desktop), keyboard use and visible focus, labelled fields, plain-language errors, loading / empty / failure states, AA contrast | `app/assets/main.css`, `app/pages/*` |
| PR-15 Capacity | 20 users, p95 27 ms; AI answer shows progress and finishes in 30 s or falls back | `scripts/loadtest.mjs`, `submission/capacity.md` |
| PR-16 Runbook | Install, configure, start/stop, users, backup/restore, rotating secrets, logs, AI or database down | [docs/runbook.md](docs/runbook.md) |
| PR-17 Data protection | Only name and work email per account; retention stated; PDPA 2010 and 2024 amendments noted | [docs/data-protection.md](docs/data-protection.md) |

**Known limits, stated honestly:**

- `npm audit` reports 13 **moderate** issues, all in build-time tooling of Nuxt and in the Excel reader's archive helpers (none
  high or critical; vulnerable `unzipper`, `uuid` and `tar` versions are overridden).
- SAP is updated by hand from the export file, because the system has no write access.
- Notifications are shown on the pages (the supplier's history shows the decision); no email is sent.
- One server with SQLite fits this company's size (20 users measured); a larger rollout would move to PostgreSQL.

## Assumptions

- This year's cost is the SAP costed BOM; last year's is the FY2025 Old Product Bom sheet; components and quantities match
  (checked).
- SAP's costing rule is reproduced exactly (see [ARCHITECTURE.md](ARCHITECTURE.md)); an approved price replaces that supplier's
  price from its effective date; the number of suppliers per item does not change through submissions.
- A supplier submits only for items SAP already lists for it; new suppliers or items are set up in SAP first.
- Effective dates are Malaysian calendar dates.

## Risks and where the AI answer should not be trusted

- **A reason is what the supplier claims,** not a verified fact. The item manager checks it before approving.
- **Theme grouping is the AI's judgement;** every quote and its submission are shown so a person can check.
- **Labels ("vague", "contradicts") come from keyword rules** and can be wrong for unusual wording.
- **Do not forward the answer to a customer as it is;** it contains internal warnings.
- Suppliers could try to put instructions in a reason; such reasons are refused and flagged, but the item manager should reject them.

## Improvement plan

**Rolling the page out to real suppliers:** start with the 5 largest suppliers for one quarter, with an account each and a
one-page guide; ask them to stop sending prices by email (keep email only as a fallback that the item manager enters through the
same form "on behalf of"); add email notifications for decisions; deploy behind the company's HTTPS proxy with backups to
another site. Risk: suppliers ignore the portal; mitigation: price changes are only accepted through it from an agreed date.

**Keeping SAP in step:** today the item manager enters the export in ME12 by hand (about 3 minutes per price). Next, ask SAP
support for an LSMW or batch input that loads the export file directly (no write access to the database is needed), then
compare the next SAP export with the approved prices automatically after each import and flag any price that was approved but
never reached SAP.

**The answer itself:** a short customer reply (3–4 sentences, ranked by contribution) separate from the internal warnings, and
a check that reasons are specific before submission ("give the cause, for example raw material, labour, freight").

## Project layout

| Folder | What is in it |
| --- | --- |
| `app/` | Nuxt pages, layout, styles, page guard |
| `server/` | API routes (`server/api`), workflow, costing, import, AI, accounts (`server/utils`), start-up plugins |
| `prompts/` | The versioned AI prompt |
| `sample_data/` | The 3-product sample (made by Scenario 1's `make_sample.py`) |
| `test/`, `e2e/` | Vitest tests and the Playwright end-to-end test |
| `scripts/` | Backup, restore, create-admin, load test, evaluation, cost report |
| `installer/` | Launcher, installer build script, Inno Setup script |
| `docs/` | Architecture diagram, runbook, data protection |
| `submission/` | Test set, evaluation, cost estimate, capacity and backup results |

Developers: [DEVELOPING.md](DEVELOPING.md). How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md).

## AI assistance

I used an AI assistant (Claude) to help write the code, tests, scripts and first drafts of the documentation. I ran the system,
the tests, the capacity test and the evaluation myself, checked the results, measured the "after" times, and reviewed and edited
every document. <!-- Edit this paragraph so it says exactly what you did. -->
