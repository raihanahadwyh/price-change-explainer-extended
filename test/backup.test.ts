// PR-5: a submission made before the backup is back after the restore.
import { describe, it, expect } from 'vitest'
import { join, dirname } from 'node:path'
import { one, openDb, setDb } from '../server/utils/db'
import type { User } from '../server/utils/auth'
import { createUser } from '../server/utils/accounts'
import { createSubmission, latestPrice, todayMY } from '../server/utils/submissions'
// @ts-expect-error plain JavaScript module shared with the command-line tools
import { backup, restore } from '../scripts/db-tools.mjs'
import { freshDb } from './helpers'
import Decimal from 'decimal.js'

describe('backup and restore', () => {
  it('brings back a submission made before the backup', async () => {
    const db = await freshDb()
    const file = one<{ file: string }>(db, 'SELECT file FROM pragma_database_list WHERE name = \'main\'')!.file
    const row = one<{ vendor_id: string, material_id: string }>(db, 'SELECT vendor_id, material_id FROM sap_prices WHERE valid_to IS NULL LIMIT 1')!
    const s = one<User>(db, 'SELECT * FROM users WHERE id = ?', await createUser(db, { email: 'b@t.example', name: 'B', role: 'supplier', vendorId: row.vendor_id, password: 'Password-123' }, null))!
    const prev = latestPrice(db, row.vendor_id, row.material_id)!
    const sub = createSubmission(db, s, { materialId: row.material_id, price: new Decimal(prev.price).plus(1).toString(), currency: prev.currency as 'MYR', priceUnit: prev.priceUnit as 1, effectiveDate: todayMY(), reason: 'Made before the backup' })

    const b = backup(file, join(dirname(file), 'backups'))
    expect(b.integrity).toBe('ok')
    expect(b.submissions).toBe(1)

    // disaster: the submission is lost
    db.exec('DELETE FROM submissions')
    expect(one<{ n: number }>(db, 'SELECT count(*) AS n FROM submissions')!.n).toBe(0)
    setDb(null)

    restore(b.file, file)
    const back = openDb(file)
    expect(one<{ reason: string }>(back, 'SELECT reason FROM submissions WHERE id = ?', sub.id)!.reason).toBe('Made before the backup')
    back.close()
  })
})
