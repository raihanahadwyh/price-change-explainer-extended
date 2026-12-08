// End-to-end test of the main journey, against the production build (npm run build first).
import { defineConfig } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORT = 3100
const dataDir = mkdtempSync(join(tmpdir(), 'pce-e2e-'))

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Locally you can point at an installed Chrome: PW_CHROME=/path/to/chrome
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning .output/server/index.mjs',
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: dataDir, PCE_APP_ROOT: process.cwd(),
      LLM_PROVIDER: 'fake', NUXT_APP_SECRET: 'e2e-only-secret-not-used-anywhere-else-123',
    },
  },
})
