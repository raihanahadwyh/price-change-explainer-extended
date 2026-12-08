<template>
  <div style="max-width: 760px; margin: 0 auto;">
    <h1>Welcome: first-time setup</h1>
    <p>This is saved only on this computer, in your own user folder. You can change the AI settings later under Administration.</p>
    <div v-if="status && !status.allowedHere" class="msg bad" role="alert">
      Setup can only be done on the computer that runs the system. Open it there at http://127.0.0.1.
    </div>

    <div v-if="done" class="card">
      <h2>Setup complete</h2>
      <p class="msg ok">Imported {{ done.import.products }} products, {{ done.import.items }} items and {{ done.import.suppliers }} suppliers.
        Re-costing reproduces SAP for {{ done.import.reproducesSap.matched }} of {{ done.import.reproducesSap.total }} items.</p>
      <template v-if="done.demoAccounts.length">
        <h3>Demonstration accounts (sample data only)</h3>
        <p>Password for all of them: <code>{{ done.demoPassword }}</code></p>
        <ul><li v-for="a in done.demoAccounts" :key="a.email"><code>{{ a.email }}</code>: {{ ROLE_NAMES[a.role] }}<template v-if="a.supplier"> ({{ a.supplier }})</template></li></ul>
      </template>
      <NuxtLink class="button" to="/login">Sign in</NuxtLink>
    </div>

    <form v-else novalidate @submit.prevent="save">
      <section class="card" aria-labelledby="s1">
        <h2 id="s1">1. AI service key</h2>
        <p v-if="status?.savedKey" class="hint">Saved key: {{ status.savedKey }} (leave the field empty to keep it)</p>
        <label for="key">OpenAI API key</label>
        <input id="key" v-model="key" type="password" autocomplete="off" @input="keyOk = false">
        <p class="hint"><a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener">Where do I get a key?</a> The key stays on this computer and is never shown again.</p>
        <details>
          <summary>Advanced</summary>
          <label for="model">Model</label>
          <input id="model" v-model.trim="model" @input="keyOk = false">
        </details>
        <p class="row"><button type="button" class="secondary" :disabled="busy || (!key && !status?.savedKey) || !model" @click="test">Test key</button></p>
        <p aria-live="polite"><span v-if="keyMsg" :class="['msg', keyOk ? 'ok' : 'bad']">{{ keyMsg }}</span></p>
      </section>

      <section class="card" aria-labelledby="s2">
        <h2 id="s2">2. Data folders</h2>
        <template v-if="useSample">
          <p class="msg ok">Using the built-in sample: 3 products (Rice Cooker 1.8L, Electric Kettle 1.7L, Air Fryer 4L) and demonstration accounts.</p>
          <button type="button" class="secondary" @click="useSample = false">Use my own folders instead</button>
        </template>
        <template v-else>
          <p>Choose the two folders, or try the system with the built-in sample.</p>
          <p><button type="button" class="secondary" :disabled="!status?.sampleAvailable" @click="useSample = true">Use sample data</button></p>
          <div v-for="f in folderFields" :key="f.id">
            <label :for="f.id">{{ f.label }}</label>
            <div class="row">
              <input :id="f.id" v-model.trim="folders[f.id]" style="flex: 1; min-width: 220px;" @change="checkFolders">
              <button type="button" class="secondary" @click="pick(f.id)">Browse…</button>
            </div>
            <p aria-live="polite"><span v-if="folderMsg[f.id]" :class="['msg', folderMsg[f.id]!.ok ? 'ok' : 'bad']">{{ folderMsg[f.id]!.message }}</span></p>
          </div>
        </template>
      </section>

      <section class="card" aria-labelledby="s3">
        <h2 id="s3">3. First administrator</h2>
        <div class="grid">
          <p><label for="an">Name</label><input id="an" v-model.trim="admin.name" autocomplete="name"></p>
          <p><label for="ae">Email</label><input id="ae" v-model.trim="admin.email" type="email" autocomplete="email"></p>
          <p><label for="ap">Password <span class="hint">(at least 10 characters, letters and numbers)</span></label><input id="ap" v-model="admin.password" type="password" autocomplete="new-password"></p>
        </div>
      </section>

      <p aria-live="polite"><span v-if="error" class="msg bad" role="alert">{{ error }}</span></p>
      <p v-if="!keyOk" class="hint">Press <b>Test key</b> first: <b>Save and start</b> is enabled when the key works.</p>
      <button type="submit" :disabled="!ready || busy">{{ busy ? 'Importing the data…' : 'Save and start' }}</button>
    </form>
  </div>
</template>

<script setup lang="ts">
interface Status { setupNeeded: boolean, allowedHere: boolean, sampleAvailable: boolean, savedKey: string | null, model: string }
// Loaded in the browser, not during server rendering: the check needs the browser's real address
const { data: status } = useFetch<Status>('/api/setup/status', { server: false })
const key = ref('')
const model = ref('gpt-6-luna')
watch(status, (s) => { if (s?.model) model.value = s.model }, { immediate: true })
const keyOk = ref(false)
const keyMsg = ref('')
const useSample = ref(false)
const folders = reactive<Record<string, string>>({ exports: '', company: '' })
const folderMsg = reactive<Record<string, { ok: boolean, message: string } | undefined>>({})
const folderFields = [
  { id: 'exports', label: 'Folder with the SAP export files' },
  { id: 'company', label: 'Folder with the company\'s Excel files (contains "price_lists" and "Old Product Bom")' },
]
const admin = reactive({ name: '', email: '', password: '' })
const busy = ref(false)
const error = ref('')
const done = ref<null | { import: { products: number, items: number, suppliers: number, reproducesSap: { matched: number, total: number } }, demoAccounts: { email: string, role: string, supplier?: string }[], demoPassword: string | null }>(null)

const foldersOk = computed(() => useSample.value || (folderMsg.exports?.ok && folderMsg.company?.ok))
const adminOk = computed(() => admin.name.length >= 2 && /.+@.+\..+/.test(admin.email) && admin.password.length >= 10)
const ready = computed(() => keyOk.value && foldersOk.value && adminOk.value)

async function test() {
  busy.value = true
  keyMsg.value = ''
  try {
    const r = await $fetch<{ ok: boolean, message: string }>('/api/setup/test-key', { method: 'POST', body: { key: key.value || undefined, model: model.value } })
    keyOk.value = r.ok
    keyMsg.value = r.message
  }
  catch (e) { keyMsg.value = errorText(e) }
  finally { busy.value = false }
}

async function checkFolders() {
  const r = await $fetch<Record<string, { ok: boolean, message: string }>>('/api/setup/check-folders', { method: 'POST', body: folders })
  Object.assign(folderMsg, r)
}

async function pick(id: string) {
  const r = await $fetch<{ path: string | null, message?: string }>('/api/setup/pick-folder', { method: 'POST' })
  if (r.path) { folders[id] = r.path; await checkFolders() }
  else if (r.message) folderMsg[id] = { ok: false, message: r.message }
}

async function save() {
  busy.value = true
  error.value = ''
  try {
    done.value = await $fetch('/api/setup/complete', { method: 'POST', body: { key: key.value || undefined, model: model.value, useSample: useSample.value, exports: folders.exports, company: folders.company, admin } })
  }
  catch (e) { error.value = errorText(e) }
  finally { busy.value = false }
}
</script>
