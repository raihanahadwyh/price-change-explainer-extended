# Runbook (PR-16)

For the person who runs Price Change Explainer Extended. Two ways to run it: the **Windows installer** (one computer) or
**Docker** (a server for the whole team). Settings are the same in both (`.env.example` lists them).

## Install

**Windows (one computer):** download `PriceChangeExplainerExtended-Setup-<version>.exe` from the GitHub Releases page and run
it (Windows may say "Windows protected your PC": **More info → Run anyway**). No administrator rights or Node.js needed.

**Docker (server):**
```bash
git clone https://github.com/YOUR-USERNAME/price-change-explainer-extended.git
cd price-change-explainer-extended
cp .env.example .env            # then edit: NUXT_APP_SECRET, LLM_API_KEY, LEGACY_EXPORTS_DIR, LEGACY_COMPANY_FILES_DIR
docker compose up -d --build
docker compose exec app node scripts/create-admin.mjs "Your Name" you@company.example   # asks for the password
```
Open http://127.0.0.1:3000 on the server. To serve other computers, put a TLS reverse proxy (for example Caddy or nginx with
a company certificate) in front of port 3000 and set `NUXT_SESSION_COOKIE_SECURE=true`.

## Configure

| Setting | Where | Notes |
| --- | --- | --- |
| AI key, model | First-run screen (installer) or `.env` (Docker); later **Administration → AI settings** | The key is tested before it is saved and never shown again |
| Legacy folders | First-run screen or `LEGACY_EXPORTS_DIR` / `LEGACY_COMPANY_FILES_DIR` (Docker) | Mounted / read **read only** |
| AI limits | `AI_DAILY_COST_CAP_USD` (default 1.00), `AI_CALLS_PER_USER_PER_HOUR` (default 20) | Above a limit, answers are made without AI, with a message |
| Sign-in cookie secret | Installer: created automatically in `%APPDATA%\PriceChangeExplainerExtended\app-secret.txt`; Docker: `NUXT_APP_SECRET` | 32+ random characters |

## Start and stop

| | Start | Stop | Status |
| --- | --- | --- | --- |
| Windows | Start menu → Price Change Explainer Extended (a black window shows the address) | Close the black window | The window shows the address and the data folder |
| Docker | `docker compose up -d` | `docker compose down` (stops cleanly, data kept in the `pce-data` volume) | `docker compose ps` (health) and `curl http://127.0.0.1:3000/api/health` |

`/api/health` returns `{"status":"ok", "database": {"status":"ok"}, ...}` when the app and its database work.

## Create and disable users

Sign in as an administrator → **Administration → Accounts**. Create an account (name, email, role, the supplier for supplier
accounts, a password of 10+ characters with letters and numbers) and give the password to the person privately. **Disable**
stops sign-in immediately; the account and its history stay for the audit trail. **Unlock** clears a lockout after 5 wrong
passwords (it also clears itself after 15 minutes). There are no default or shared passwords. The demo accounts exist only
when the sample data was chosen at setup.

Lost the only administrator password (Docker): `docker compose exec app node scripts/create-admin.mjs "Name" email` creates
another administrator.

## Import the legacy files again

When SAP exports or the Excel files are updated: **Administration → Import again**. The import is read only on the files,
replaces only the legacy copy in the database (never accounts, submissions or the audit trail), and reports what it found
(unknown suppliers, prices in Excel that differ from SAP) under "Found in the files". It also checks that re-costing still
reproduces SAP's cost for every item.

## Keep SAP in step

The system cannot write to SAP. Each working day (or after approvals): **Approvals → Export new approved prices** downloads
`SAP-<date-time>.csv`. Enter each row in SAP with **ME12** (change info record: vendor, material, new condition valid from the
effective date, price, currency, price unit). The next SAP export and **Import again** then bring SAP's own prices back in, and
the procurement page shows SAP and the system agreeing. Earlier exports can be downloaded again from the same page.

## Backup and restore (PR-5)

**Back up** (safe while the system runs; a consistent copy using SQLite `VACUUM INTO`):
```bash
npm run backup                                         # from source: writes <data folder>/backups/pce-<date>-<time>.sqlite
docker compose exec app node scripts/backup.mjs        # Docker: inside the pce-data volume, /data/backups
```
Windows installer (PowerShell; the data folder is `%APPDATA%\PriceChangeExplainerExtended`):
```powershell
$app = "$env:LOCALAPPDATA\Programs\PriceChangeExplainerExtended"
& "$app\node\node.exe" "$app\scripts\backup.mjs"                        # writes %APPDATA%\PriceChangeExplainerExtended\backups\...
& "$app\node\node.exe" "$app\scripts\restore.mjs" "<backup file>"       # only while the system is stopped
```
Schedule a daily backup (cron / Task Scheduler) and copy the backup folder to another disk. Keep 30 days.

**Restore:** stop the system, then
```bash
npm run restore -- .data/backups/pce-20261208-101500.sqlite
docker compose run --rm app node scripts/restore.mjs /data/backups/pce-20261208-101500.sqlite
```
The current database is kept as `pce.sqlite.before-restore`. Start the system again. The test that a submission made before
the backup is back after a restore is `test/backup.test.ts` (runs in CI); see `submission/backup_restore.md`.

## Rotate secrets

| Secret | How | Effect |
| --- | --- | --- |
| AI key | Create a new key at the AI provider, **Administration → AI settings → Test and save**, then revoke the old key at the provider | No restart needed |
| Sign-in cookie secret | Docker: new `NUXT_APP_SECRET` in `.env`, `docker compose up -d`. Windows: delete `app-secret.txt` in the data folder and restart | Everyone has to sign in again |
| A user's password | **Administration → Accounts** (reset), or the user is locked out after 5 wrong attempts | |

## Read the logs

Logs are one JSON object per line on the console: `time`, `level`, `msg`, and for requests `requestId`, `method`, `path`,
`status`, `ms`, `userId`. Docker: `docker compose logs -f app`. Windows: the black launcher window. Every response carries
an `X-Request-Id` header: find the same id in the log to follow one request. Passwords, keys, cookies and emails are never
logged. AI calls (model, tokens, cost, time, what the checker removed) are in the `ai_calls` table and on the Administration page.

## When something is down

| Problem | What users see | What to do |
| --- | --- | --- |
| **AI service down, slow, key revoked or out of credit** | The answer is still given, "AI not used: …" with the reason; numbers and quoted reasons are complete | Check the key under Administration → AI settings (Test and save); check the provider's status page; nothing else stops working |
| **Daily AI budget reached** | "AI not used: today's AI budget … has been reached" | Raise `AI_DAILY_COST_CAP_USD` or wait until tomorrow (Malaysia time) |
| **Database unavailable** (disk full, file locked, damaged) | Errors on every page; `/api/health` returns 503 | Check disk space and the data folder permissions; restart. If the file is damaged, restore the latest backup (above) |
| **Import fails** | "Import failed: …" with the reason (for example a missing file or a SAP control total that does not match) | Fix the export (run the SAP EXPORT again), then Import again. The previous data stays in place until an import succeeds |
| **Port in use** (Windows) | The launcher takes the next free port and shows it | Nothing |
| **Locked out** | "Too many wrong passwords…" | Wait 15 minutes, or an administrator unlocks the account |

## Security incident

If the database, a backup, the `.env` file or the AI key may have been exposed: rotate the AI key and the cookie secret (above),
disable affected accounts and reset their passwords, keep the logs and the audit trail, and inform the company's data
protection officer immediately (see `docs/data-protection.md`).
