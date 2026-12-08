// npm run backup  -> writes a consistent copy of the database to <data folder>/backups (safe while running)
import { backup } from './db-tools.mjs'

const r = backup(process.argv[2], process.argv[3])
console.log(`Backup written: ${r.file} (${r.bytes} bytes, integrity ${r.integrity}, ${r.submissions} submissions)`)
