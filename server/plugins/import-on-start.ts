// Docker / server installs: if setup is marked complete (SETUP_COMPLETE=1) and nothing was imported yet,
// import the legacy files once at start-up. Later imports run from the Administration page.
import { useDb } from '../utils/db'
import { lastImport, runImport, folderCheck } from '../utils/import/run'
import { dataFolders, getSetting } from '../utils/settings'
import { log } from '../utils/log'

export default defineNitroPlugin(() => {
  const db = useDb()
  if (getSetting('SETUP_COMPLETE') !== '1' || lastImport(db)) return
  const f = dataFolders()
  if (folderCheck(f.exports, f.company)) return
  runImport(db, f.exports, f.company, null)
    .then(s => log('info', 'first import done', { products: s.products, reproducesSap: s.reproducesSap }))
    .catch(e => log('error', 'first import failed', { error: (e as Error).message }))
})
