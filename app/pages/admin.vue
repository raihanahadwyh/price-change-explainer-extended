<template>
  <div>
    <h1>Administration</h1>

    <section class="card" aria-labelledby="acc">
      <h2 id="acc">Accounts</h2>
      <div class="table-wrap">
        <table>
          <caption class="sr-only">All accounts</caption>
          <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">State</th><th scope="col">Actions</th></tr></thead>
          <tbody>
            <tr v-for="u in data?.users" :key="u.id">
              <td>{{ u.name }}<span v-if="u.isDemo" class="badge">demo</span></td>
              <td>{{ u.email }}</td>
              <td>{{ ROLE_NAMES[u.role] }}<div v-if="u.vendorName" class="hint">{{ u.vendorName }}</div></td>
              <td><span :class="['badge', u.active ? 'approved' : 'rejected']">{{ u.active ? 'active' : 'disabled' }}</span><span v-if="u.lockedUntil && new Date(u.lockedUntil) > new Date()" class="badge flag">locked</span></td>
              <td class="row">
                <button type="button" class="secondary" :disabled="u.id === me.user?.id" @click="patch(u.id, { active: !u.active })">{{ u.active ? 'Disable' : 'Enable' }}</button>
                <button v-if="u.lockedUntil" type="button" class="secondary" @click="patch(u.id, { unlock: true })">Unlock</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p aria-live="polite"><span v-if="accMsg" :class="['msg', accOk ? 'ok' : 'bad']">{{ accMsg }}</span></p>

      <h3>Create an account</h3>
      <form novalidate @submit.prevent="create">
        <div class="grid">
          <p><label for="n">Name</label><input id="n" v-model.trim="nu.name"></p>
          <p><label for="e">Email</label><input id="e" v-model.trim="nu.email" type="email"></p>
          <p><label for="r">Role</label><select id="r" v-model="nu.role"><option v-for="(v, k) in ROLE_NAMES" :key="k" :value="k">{{ v }}</option></select></p>
          <p v-if="nu.role === 'supplier'"><label for="v">Supplier</label><select id="v" v-model="nu.vendorId"><option value="" disabled>Choose</option><option v-for="v in data?.vendors" :key="v.id" :value="v.id">{{ v.name }}</option></select></p>
          <p><label for="p">Password <span class="hint">(10+ characters, letters and numbers; give it to the person privately)</span></label><input id="p" v-model="nu.password" type="password" autocomplete="new-password"></p>
        </div>
        <button type="submit">Create account</button>
      </form>
    </section>

    <section class="card" aria-labelledby="imp">
      <h2 id="imp">Data from the legacy system</h2>
      <p>Source: {{ ov?.data.sample ? 'built-in sample data' : `${ov?.data.exports} and ${ov?.data.company}` }}. The files are only read, never changed.</p>
      <p v-if="ov?.import">Last import {{ fmt(ov.import.finished_at) }}: <b>{{ ov.import.status }}</b>.
        <template v-if="typeof ov.import.summary === 'object'"> {{ ov.import.summary.products }} products, {{ ov.import.summary.items }} items, {{ ov.import.summary.suppliers }} suppliers; re-costing reproduces SAP for {{ ov.import.summary.reproducesSap.matched }}/{{ ov.import.summary.reproducesSap.total }} items.</template></p>
      <button type="button" :disabled="importing" @click="runImport">{{ importing ? 'Importing…' : 'Import again' }}</button>
      <p aria-live="polite"><span v-if="impMsg" :class="['msg', impOk ? 'ok' : 'bad']">{{ impMsg }}</span></p>
      <details v-if="ov?.issues.length"><summary>Found in the files ({{ ov.issues.length }}): flagged, not dropped</summary>
        <ul><li v-for="(i, n) in ov.issues" :key="n"><b>{{ i.kind }}</b>: {{ i.detail }} <span class="src">{{ i.source }}</span></li></ul></details>
    </section>

    <section class="card" aria-labelledby="ai">
      <h2 id="ai">AI settings</h2>
      <p>Key: {{ ov?.ai.key || 'not set' }} · today {{ ov?.ai.callsToday }} calls, USD {{ ov?.ai.costToday.toFixed(4) }} of the daily cap USD {{ ov?.ai.dailyCap }}.</p>
      <form novalidate @submit.prevent="saveAi">
        <div class="grid">
          <p><label for="k">New key <span class="hint">(leave empty to keep the current one)</span></label><input id="k" v-model="ai.key" type="password" autocomplete="off"></p>
          <p><label for="m">Model</label><input id="m" v-model.trim="ai.model"></p>
        </div>
        <button type="submit">Test and save</button>
      </form>
      <p aria-live="polite"><span v-if="aiMsg" :class="['msg', aiOk ? 'ok' : 'bad']">{{ aiMsg }}</span></p>
    </section>

    <section class="card" aria-labelledby="aud">
      <h2 id="aud">Audit trail <span class="hint">(latest 100; cannot be changed)</span></h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Record</th><th scope="col">Reason</th></tr></thead>
          <tbody><tr v-for="a in ov?.audit" :key="a.id"><td>{{ fmt(a.at) }}</td><td>{{ a.userEmail ?? '-' }}</td><td>{{ a.action }}</td><td>{{ a.entity }} {{ a.entityId }}</td><td>{{ a.reason }}</td></tr></tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const me = useMe()
const { data, refresh } = await useFetch<{ users: { id: number, name: string, email: string, role: string, vendorName: string | null, active: number, isDemo: number, lockedUntil: string | null }[], vendors: { id: string, name: string }[] }>('/api/admin/users')
const { data: ov, refresh: refreshOv } = await useFetch<{ import: { finished_at: string, status: string, summary: { products: number, items: number, suppliers: number, reproducesSap: { matched: number, total: number } } | string } | null, issues: { kind: string, detail: string, source: string }[], audit: { id: number, at: string, userEmail: string | null, action: string, entity: string, entityId: string, reason: string }[], ai: { model: string, key: string, callsToday: number, costToday: number, dailyCap: string }, data: { exports: string, company: string, sample: boolean } }>('/api/admin/overview')
const nu = reactive({ name: '', email: '', role: 'supplier', vendorId: '', password: '' })
const ai = reactive({ key: '', model: ov.value?.ai.model ?? '' })
const accMsg = ref(''); const accOk = ref(false)
const impMsg = ref(''); const impOk = ref(false); const importing = ref(false)
const aiMsg = ref(''); const aiOk = ref(false)
const fmt = (t: string) => new Date(t).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })

async function patch(id: number, body: Record<string, unknown>) {
  try { await $fetch(`/api/admin/users/${id}`, { method: 'PATCH', body }); accOk.value = true; accMsg.value = 'Saved.'; await refresh(); await refreshOv() }
  catch (e) { accOk.value = false; accMsg.value = errorText(e) }
}
async function create() {
  try {
    await $fetch('/api/admin/users', { method: 'POST', body: { ...nu, vendorId: nu.role === 'supplier' ? nu.vendorId : null } })
    accOk.value = true; accMsg.value = `Account created for ${nu.email}.`
    Object.assign(nu, { name: '', email: '', password: '' })
    await refresh(); await refreshOv()
  }
  catch (e) { accOk.value = false; accMsg.value = errorText(e) }
}
async function runImport() {
  importing.value = true
  try { const s = await $fetch<{ products: number }>('/api/admin/import', { method: 'POST' }); impOk.value = true; impMsg.value = `Imported ${s.products} products.`; await refreshOv() }
  catch (e) { impOk.value = false; impMsg.value = errorText(e) }
  finally { importing.value = false }
}
async function saveAi() {
  try { const r = await $fetch<{ message: string }>('/api/admin/settings', { method: 'POST', body: { key: ai.key || undefined, model: ai.model } }); aiOk.value = true; aiMsg.value = r.message; ai.key = ''; await refreshOv() }
  catch (e) { aiOk.value = false; aiMsg.value = errorText(e) }
}
</script>
