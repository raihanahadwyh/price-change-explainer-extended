// The system's own database: SQLite in the data folder (PR-3). Never the legacy SAP database.
// Uses Node's built-in SQLite (node:sqlite), so there is no compiled driver to install.
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { MIGRATIONS } from './migrations'
import { dataDir } from './settings'

export type DB = DatabaseSync
let instance: DatabaseSync | null = null

export function dbFile(): string {
  return process.env.DATABASE_FILE || join(dataDir(), 'pce.sqlite')
}

export function openDb(file = dbFile()): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  migrate(db)
  return db
}

export function useDb(): DatabaseSync {
  if (!instance) instance = openDb()
  return instance
}

/** For tests and for restore: replace the open connection. */
export function setDb(db: DatabaseSync | null) {
  if (instance && instance !== db) instance.close()
  instance = db
}

export function migrate(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT NOT NULL)')
  const done = new Set((db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(r => r.version))
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue
    tx(db, () => {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(m.version, m.name, new Date().toISOString())
    })
  }
}

/** Run fn in one transaction: all or nothing. */
export function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  }
  catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}

export function all<T = Record<string, unknown>>(db: DatabaseSync, sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...(params as never[])) as T[]
}

export function one<T = Record<string, unknown>>(db: DatabaseSync, sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...(params as never[])) as T | undefined
}

export function run(db: DatabaseSync, sql: string, ...params: unknown[]) {
  return db.prepare(sql).run(...(params as never[]))
}
