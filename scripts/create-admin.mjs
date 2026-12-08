// node scripts/create-admin.mjs "Name" email@example.com
// Asks for the password without showing it. For Docker/server installs (docker compose exec app node scripts/create-admin.mjs ...).
import { createInterface } from 'node:readline'
import { createAdmin } from './db-tools.mjs'

const [name, email] = process.argv.slice(2)
if (!name || !email) { console.error('Usage: node scripts/create-admin.mjs "Name" email@example.com'); process.exit(1) }
const password = process.env.ADMIN_PASSWORD || await new Promise((resolve) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  rl.stdoutMuted = true
  rl._writeToOutput = (s) => { if (!rl.stdoutMuted || s.includes('Password')) rl.output.write(s) }
  rl.question('Password (10+ characters, letters and numbers): ', (p) => { rl.close(); console.log(); resolve(p) })
})
const id = createAdmin(name, email, password)
console.log(`Administrator ${email} created (id ${id}). Sign in at the system's address.`)
