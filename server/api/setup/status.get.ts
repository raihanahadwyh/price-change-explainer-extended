// GET /api/setup/status - what the first-run screen needs. Never returns the key itself.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { useDb } from '../../utils/db'
import { appRoot, getSetting, maskedKey } from '../../utils/settings'
import { isLocalRequest, setupComplete } from '../../utils/auth'

export default defineEventHandler((event) => {
  const done = setupComplete(useDb())
  return {
    setupNeeded: !done,
    allowedHere: isLocalRequest(event),
    sampleAvailable: existsSync(join(appRoot(), 'sample_data', 'exports')),
    savedKey: done ? null : maskedKey(),
    model: getSetting('LLM_MODEL'),
  }
})
