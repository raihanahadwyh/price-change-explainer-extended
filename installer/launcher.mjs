// What the Start menu / desktop shortcut runs:  node\node.exe --disable-warning=ExperimentalWarning launcher.mjs
// - keeps the user's data in %APPDATA%\PriceChangeExplainerExtended (settings, database, backups)
// - creates the sign-in cookie secret once, on this computer only
// - starts the system on 127.0.0.1 (port 3000, or the next free one) and opens the browser
// - closing this window stops the system
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const dataDir = join(process.env.APPDATA || join(homedir(), '.config'), 'PriceChangeExplainerExtended')
mkdirSync(dataDir, { recursive: true })

const secretFile = join(dataDir, 'app-secret.txt')
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('base64url'), { mode: 0o600 })

function free(port) {
  return new Promise((resolve) => {
    const s = createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)))
    s.listen(port, '127.0.0.1')
  })
}
let port = 3000
while (!(await free(port))) {
  port++
  if (port > 3050) { console.error('No free port between 3000 and 3050. Close other programs and try again.'); process.exit(1) }
}

Object.assign(process.env, {
  NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
  PCE_INSTALLED: '1', PCE_APP_ROOT: join(root, 'app'), DATA_DIR: dataDir,
  NUXT_APP_SECRET: readFileSync(secretFile, 'utf8').trim(),
})
const url = `http://127.0.0.1:${port}`
console.log('Price Change Explainer (extended)')
console.log(`Running at ${url}  (your browser opens by itself)`)
console.log('Close this window to stop the system.')
console.log(`Your settings, database and backups: ${dataDir}`)
console.log('')

async function openWhenReady() {
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${url}/api/health`)).ok) break } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 500))
  }
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
}
openWhenReady()
await import(pathToFileURL(join(root, 'app', '.output', 'server', 'index.mjs')).href)
