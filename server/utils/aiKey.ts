// "Test key": one tiny request (model details), costs nothing.
import { getSetting } from './settings'

export async function testKey(key: string, model: string): Promise<{ ok: boolean, message: string }> {
  // The stand-in model used by the automated tests and CI: no network, no cost
  if (getSetting('LLM_PROVIDER') === 'fake') return { ok: true, message: 'Test mode: the stand-in model is used (LLM_PROVIDER=fake).' }
  try {
    const { default: OpenAI } = await import('openai')
    const client = new OpenAI({ apiKey: key, timeout: 15_000, maxRetries: 0 })
    await client.models.retrieve(model)
    return { ok: true, message: `Key accepted; model "${model}" is available.` }
  }
  catch (e) {
    const name = (e as Error).constructor?.name ?? 'Error'
    if (name.includes('Authentication')) return { ok: false, message: 'The key was rejected. Check that you copied the whole key.' }
    if (name.includes('NotFound')) return { ok: false, message: `The key works, but the model "${model}" was not found.` }
    if (name.includes('PermissionDenied')) return { ok: false, message: `The key works, but your project cannot use the model "${model}".` }
    if (name.includes('Connection') || name.includes('Timeout')) return { ok: false, message: 'Could not reach the AI service. Check the internet connection.' }
    return { ok: false, message: `Test failed (${name}).` }
  }
}
