// Backup, restore and account tools that work on the database file directly (PR-5, PR-16).
// Used by scripts/backup.mjs, scripts/restore.mjs, scripts/create-admin.mjs and the tests.
import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// In the Windows installation these scripts sit next to launcher.mjs: then the data is in %APPDATA%
const installed = process.env.PCE_INSTALLED === '1' || existsSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'launcher.mjs'))

export function dataDir() {
  return process.env.DATA_DIR
    || (installed ? join(process.env.APPDATA || join(homedir(), '.config'), 'PriceChangeExplainerExtended') : join(process.cwd(), '.data'))
}
export const dbFile = () => process.env.DATABASE_FILE || join(dataDir(), 'pce.sqlite')

/** A consistent copy, safe while the system is running (SQLite VACUUM INTO). */
export function backup(file = dbFile(), outDir = join(dataDir(), 'backups')) {
  if (!existsSync(file)) throw new Error(`No database at ${file}`)
  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  const out = join(outDir, `pce-${stamp}.sqlite`)
  const db = new DatabaseSync(file)
  try { db.prepare('VACUUM INTO ?').run(out) } finally { db.close() }
  const check = new DatabaseSync(out, { readOnly: true })
  try {
    const ok = check.prepare('PRAGMA integrity_check').get()
    const subs = check.prepare('SELECT count(*) AS n FROM submissions').get().n
    return { file: out, bytes: statSync(out).size, integrity: Object.values(ok)[0], submissions: subs }
  } finally { check.close() }
}

/** Replace the database with a backup. Stop the system first. */
export function restore(backupFile, file = dbFile()) {
  const src = new DatabaseSync(backupFile, { readOnly: true })
  try {
    const ok = Object.values(src.prepare('PRAGMA integrity_check').get())[0]
    if (ok !== 'ok') throw new Error(`The backup is damaged: ${ok}`)
  } finally { src.close() }
  mkdirSync(dirname(file), { recursive: true })
  if (existsSync(file)) copyFileSync(file, `${file}.before-restore`)
  for (const ext of ['-wal', '-shm']) rmSync(file + ext, { force: true })
  copyFileSync(backupFile, file)
  return { restored: file, keptOld: existsSync(`${file}.before-restore`) ? `${file}.before-restore` : null }
}

function bcrypt() {
  // bcryptjs from the project (source) or from the built server (Docker, installer)
  for (const base of [process.cwd(), join(process.cwd(), '.output', 'server')]) {
    try { return createRequire(join(base, 'package.json'))('bcryptjs') } catch { /* try next */ }
  }
  throw new Error('bcryptjs not found')
}

/** Create an administrator from the command line (Docker installs, where the setup page is not available). */
export function createAdmin(name, email, password, file = dbFile()) {
  if (!/.+@.+\..+/.test(email)) throw new Error('Enter a valid email address.')
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw new Error('The password must have at least 10 characters with letters and numbers.')
  const db = new DatabaseSync(file)
  try {
    const exists = db.prepare('SELECT name FROM sqlite_master WHERE type = ? AND name = ?').get('table', 'users')
    if (!exists) throw new Error('The database is not ready. Start the system once first.')
    const hash = bcrypt().hashSync(password, 12)
    const now = new Date().toISOString()
    const id = db.prepare('INSERT INTO users (email, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(email.toLowerCase(), name, 'admin', hash, now).lastInsertRowid
    db.prepare('INSERT INTO audit_log (at, action, entity, entity_id, new_value, reason) VALUES (?, ?, ?, ?, ?, ?)')
      .run(now, 'account created', 'user', String(id), JSON.stringify({ email, role: 'admin' }), 'created from the command line')
    return Number(id)
  } finally { db.close() }
}
