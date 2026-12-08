# Developing

Needs **Node.js 22.13 or later** (22 LTS or 24; the database uses Node's built-in `node:sqlite`) and, for the production
deployment, **Docker**. Commands are for Windows PowerShell.

## Get the code and run it

```powershell
git clone https://github.com/YOUR-USERNAME/price-change-explainer-extended.git
cd price-change-explainer-extended
npm ci
Copy-Item .env.example .env
notepad .env        # NUXT_APP_SECRET (32+ random characters), LLM_API_KEY, and the two legacy folders or USE_SAMPLE_DATA=1
npm run dev         # http://localhost:3000 (development server, hot reload)
```

The first visit opens the setup page (key, folders or sample, first administrator). The database and settings go to `.data/`
(git-ignored). Delete `.data/` to start again from the setup page.

**Production build from source:** `npm run build` then `npm start` (http://localhost:3000; `PORT` and `HOST` change it).

To contribute: fork on GitHub, work on a branch, open a pull request; CI must pass.

## Tests

```powershell
npm test                                  # unit and workflow tests (Vitest): re-costing, validation, roles, approval flow, AI checker, backup/restore
npm run build; npx playwright install chromium; npm run test:e2e   # end-to-end: setup -> supplier -> item manager -> procurement, in a browser
npm run lint
npm run typecheck
```

All tests use `sample_data/` and the stand-in AI model (`LLM_PROVIDER=fake`): no key, no real data, no cost. GitHub Actions
(`.github/workflows/ci.yml`) runs lint, type check, tests, `npm audit` for high/critical issues, the build, the end-to-end test
and the Docker build on every push.

## Measurements for the submission

```powershell
# capacity (PR-15): needs a running build set up with the sample data
node scripts/loadtest.mjs http://127.0.0.1:3000 <demo password> 60 20     # -> submission/capacity.md

# evaluation (Part F): on a FRESH system with a real key and both models usable by it
node scripts/evaluate.mjs http://127.0.0.1:3000 admin@example.com "<admin password>" gpt-6-luna,gpt-4.1-mini
node scripts/cost-report.mjs gpt-6-luna 0.10 0.50 2026-12-08 60          # -> submission/cost_estimate.md
```

## Docker

```powershell
docker compose up -d --build
docker compose exec app node scripts/create-admin.mjs "Your Name" you@example.com
docker compose logs -f app
docker compose down
```

## Windows installer

Pushing a tag builds it on GitHub (`.github/workflows/release.yml`) and attaches it to the release:

```powershell
git tag v1.0.0
git push origin v1.0.0
```

By hand on Windows (Node.js 22 and Inno Setup 6 installed): `powershell -ExecutionPolicy Bypass -File installer\build.ps1 -Version 1.0.0`.
The installer contains `node.exe`, the built app (`.output`), the sample data, the launcher and the backup scripts, never a
key, `.env`, database or test account.

## Working rules

- Small commits on a branch, merged by pull request when CI is green.
- Never commit `.env`, a key, a database (`*.sqlite`), `.data/`, the company's files, or `dist/`/`build/`.
- Before pushing, both must print nothing:
  ```powershell
  git ls-files | Select-String -Pattern '(^|/)\.env$'
  git grep -n -I -E "sk-[A-Za-z0-9_-]{20,}"
  ```
- A new database change is a **new** migration at the end of `server/utils/migrations.ts`; never edit an applied one.
- A new prompt is a new file (`prompts/explain_v2.txt`) and a new `PROMPT_VERSION`.

## Where things live

| To change… | Edit |
| --- | --- |
| Pages | `app/pages/*.vue`, layout `app/layouts/default.vue`, styles `app/assets/main.css` |
| Who may open which page | `app/middleware/auth.global.ts` (pages) and the `requireUser(event, [roles])` line of each route (server, the real check) |
| Submission rules (validation, 30% flag, duplicates, approval, export) | `server/utils/submissions.ts` |
| Re-costing | `server/utils/costing.ts` |
| Import of the legacy files | `server/utils/import/sap.ts`, `excel.ts`, `run.ts` |
| AI: input, checker, fallback, limits | `server/utils/explain.ts`; prompt `prompts/explain_v1.txt` |
| Accounts, sign-in, lockout | `server/utils/auth.ts`, `server/utils/accounts.ts`, `server/api/auth/*` |
| Database schema | `server/utils/migrations.ts` |
| Settings and defaults | `server/utils/settings.ts`, `.env.example` |
| Security headers, rate and size limits, cookie | `nuxt.config.ts` |
| Backup, restore, create-admin | `scripts/db-tools.mjs` |
| Installer | `installer/` |
