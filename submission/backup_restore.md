# Backup and restore test (PR-5)

Run on 2026-12-08 02:04 UTC against the production build, with the commands in `docs/runbook.md`.

- 1. Supplier submitted price #1 ("Submitted BEFORE the backup") on the running system.
- 2. Backup while running: Backup written: <data folder>/backups/pce-20261208-020455.sqlite (204800 bytes, integrity ok, 1 submissions)
- 3. Another submission ("Submitted AFTER the backup") was made after the backup.
- 4. System stopped and the database file deleted (simulated disk loss).
- 5. Restore: Restored into <data folder>/pce.sqlite. Start the system again.
- 6. After restart: submission #1 "Submitted BEFORE the backup" is BACK; the one made after the backup is absent, as expected.
- 7. Health after restore: ok, database ok.

**Result: PASS.** A submission made before the backup is back after the restore. The same check runs on every push in
`test/backup.test.ts` (GitHub Actions).
