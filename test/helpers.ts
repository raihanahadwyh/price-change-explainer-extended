// Shared test setup: a fresh database in a temporary folder, filled from sample_data/ by the real import job.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb, setDb, type DB } from '../server/utils/db'
import { runImport } from '../server/utils/import/run'

export const SAMPLE = join(process.cwd(), 'sample_data')

export async function freshDb(): Promise<DB> {
  const dir = mkdtempSync(join(tmpdir(), 'pce2-'))
  process.env.DATA_DIR = dir
  const db = openDb(join(dir, 'test.sqlite'))
  setDb(db)
  await runImport(db, join(SAMPLE, 'exports'), join(SAMPLE, 'company_files'), null)
  return db
}
