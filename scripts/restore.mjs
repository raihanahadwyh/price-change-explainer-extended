// npm run restore -- <backup file>   (stop the system first; the current database is kept as *.before-restore)
import { restore } from './db-tools.mjs'

if (!process.argv[2]) { console.error('Usage: npm run restore -- <backup file>'); process.exit(1) }
const r = restore(process.argv[2])
console.log(`Restored into ${r.restored}.${r.keptOld ? ` The previous database was kept as ${r.keptOld}.` : ''} Start the system again.`)
