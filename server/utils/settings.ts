// One settings loader (SUBMISSION.md 3.3 rule 6): environment variables first (developers, Docker),
// then settings.json in the user's data folder (written by the first-run screen of the installed system).
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export const APP_FOLDER = 'PriceChangeExplainerExtended'

export const SETTING_NAMES = [
  'LLM_PROVIDER', 'LLM_API_KEY', 'LLM_MODEL', 'LLM_TIMEOUT_SECONDS',
  'LLM_PRICE_INPUT_PER_1M', 'LLM_PRICE_OUTPUT_PER_1M', 'AI_DAILY_COST_CAP_USD', 'AI_CALLS_PER_USER_PER_HOUR',
  'EXPORTS_DIR', 'COMPANY_FILES_DIR', 'USE_SAMPLE_DATA', 'SETUP_COMPLETE',
] as const
export type SettingName = typeof SETTING_NAMES[number]

const DEFAULTS: Partial<Record<SettingName, string>> = {
  LLM_PROVIDER: 'openai',
  LLM_MODEL: 'gpt-6-luna',
  LLM_TIMEOUT_SECONDS: '25',
  // https://developers.openai.com/api/docs/pricing, read 2026-12-07
  LLM_PRICE_INPUT_PER_1M: '0.10',
  LLM_PRICE_OUTPUT_PER_1M: '0.50',
  AI_DAILY_COST_CAP_USD: '1.00',
  AI_CALLS_PER_USER_PER_HOUR: '20',
  USE_SAMPLE_DATA: '0',
}

/** Where the database, settings, backups and logs live. */
export function dataDir(): string {
  const dir = process.env.DATA_DIR
    || (process.env.PCE_INSTALLED === '1'
      ? join(process.env.APPDATA || join(homedir(), '.config'), APP_FOLDER)
      : join(process.cwd(), '.data'))
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

/** Where the program's own read-only files are (sample data, prompts). */
export function appRoot(): string {
  return process.env.PCE_APP_ROOT || process.cwd()
}

export function settingsFile(): string {
  return join(dataDir(), 'settings.json')
}

export function readSettingsFile(): Record<string, string> {
  try {
    return existsSync(settingsFile()) ? JSON.parse(readFileSync(settingsFile(), 'utf8')) : {}
  }
  catch {
    return {}
  }
}

export function getSetting(name: SettingName): string | undefined {
  const fromEnv = process.env[name]
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv
  const fromFile = readSettingsFile()[name]
  if (fromFile !== undefined && fromFile !== '') return String(fromFile)
  return DEFAULTS[name]
}

export function numberSetting(name: SettingName, fallback: number): number {
  const m = String(getSetting(name) ?? '').match(/\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : fallback
}

/** Only known names are written; the file is replaced atomically. */
export function saveSettings(values: Partial<Record<SettingName, string>>) {
  const current = readSettingsFile()
  for (const [k, v] of Object.entries(values)) {
    if ((SETTING_NAMES as readonly string[]).includes(k) && v !== undefined) current[k] = v
  }
  const tmp = settingsFile() + '.tmp'
  writeFileSync(tmp, JSON.stringify(current, null, 2), 'utf8')
  renameSync(tmp, settingsFile())
}

export function maskedKey(): string {
  const key = getSetting('LLM_API_KEY') || ''
  return key.length > 8 ? `••••••••${key.slice(-4)}` : ''
}

export function dataFolders(): { exports: string, company: string, sample: boolean } {
  if (getSetting('USE_SAMPLE_DATA') === '1') {
    return { exports: join(appRoot(), 'sample_data', 'exports'), company: join(appRoot(), 'sample_data', 'company_files'), sample: true }
  }
  return { exports: getSetting('EXPORTS_DIR') || '', company: getSetting('COMPANY_FILES_DIR') || '', sample: false }
}
