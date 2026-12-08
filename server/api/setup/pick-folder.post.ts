// POST /api/setup/pick-folder - opens the Windows folder picker on this computer (local only, setup only).
import { execFile } from 'node:child_process'
import { guardSetup } from '../../utils/setupGuard'

const SCRIPT = 'Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; '
  + '$d.ShowNewFolderButton = $false; if ($d.ShowDialog() -eq "OK") { [Console]::OutputEncoding = [Text.Encoding]::UTF8; $d.SelectedPath }'

export default defineEventHandler((event) => {
  guardSetup(event)
  if (process.platform !== 'win32') return { path: null, message: 'The folder picker works on Windows; type the folder path instead.' }
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', SCRIPT], { timeout: 120_000, windowsHide: true }, (err, stdout) => {
      resolve({ path: err ? null : stdout.trim() || null })
    })
  })
})
