<template>
  <div>
    <h1>Approvals</h1>
    <div class="row" role="tablist" aria-label="Show">
      <button v-for="s in ['pending', 'approved', 'rejected', 'all']" :key="s" type="button" role="tab" :aria-selected="status === s" :class="status === s ? '' : 'secondary'" @click="status = s">{{ s }}</button>
    </div>

    <p v-if="pending" class="hint">Loading…</p>
    <p v-else-if="!rows?.length" class="hint">Nothing here.</p>
    <div v-for="s in rows" v-else :key="s.id" class="card">
      <div class="row" style="justify-content: space-between;">
        <h2 style="margin: 0;">{{ s.description }} <span class="hint">({{ s.materialId.replace(/^0+/, '') }})</span></h2>
        <span><span :class="['badge', s.status]">{{ s.status }}</span> <span v-if="s.flagged" class="badge flag">change above 30%</span></span>
      </div>
      <p>
        <b>{{ s.vendorName }}</b><span v-if="!s.vendorInSap" class="badge flag">supplier not in SAP</span>
        asks <b>{{ s.price }} {{ s.currency }}</b> per {{ s.priceUnit }} from <b>{{ s.effectiveDate }}</b>
        <template v-if="s.previousPrice"> (now {{ s.previousPrice }} {{ s.previousCurrency }} per {{ s.previousPriceUnit }}; <span :class="Number(s.changePct) > 0 ? 'up' : 'down'">{{ Number(s.changePct) > 0 ? '+' : '' }}{{ s.changePct }}%</span>)</template>.
        <span class="hint">Submitted {{ fmt(s.submittedAt) }}.</span>
      </p>
      <p><b>Supplier's reason:</b></p>
      <blockquote>{{ s.reason }}</blockquote>
      <p v-if="s.status !== 'pending'" class="hint">{{ s.status }} by {{ s.decidedBy }} on {{ fmt(s.decidedAt!) }}<template v-if="s.decisionReason">: {{ s.decisionReason }}</template><template v-if="s.exportBatch"> · exported in {{ s.exportBatch }}</template></p>
      <form v-else novalidate @submit.prevent>
        <p><label :for="`chk-${s.id}`"><input :id="`chk-${s.id}`" v-model="checked[s.id]" type="checkbox">I have checked the supplier's reason</label></p>
        <p><label :for="`r-${s.id}`">Your note <span class="hint">(required to reject; shown to the supplier)</span></label>
          <input :id="`r-${s.id}`" v-model="notes[s.id]" maxlength="500"></p>
        <div class="row">
          <button type="button" :disabled="busy === s.id || !checked[s.id]" @click="decide(s.id, 'approved')">Approve</button>
          <button type="button" class="danger" :disabled="busy === s.id || (notes[s.id] ?? '').trim().length < 5" @click="decide(s.id, 'rejected')">Reject</button>
        </div>
        <p aria-live="polite"><span v-if="msgs[s.id]" class="msg bad" role="alert">{{ msgs[s.id] }}</span></p>
      </form>
    </div>

    <section class="card" aria-labelledby="exp">
      <h2 id="exp">Export approved prices for SAP</h2>
      <p>Creates a CSV file with every approved price not exported yet. Enter them in SAP with ME12 (info record), valid from the effective date.</p>
      <button type="button" @click="exportNow">Export new approved prices</button>
      <p aria-live="polite"><span v-if="exportMsg" :class="['msg', exportOk ? 'ok' : 'warn']">{{ exportMsg }}</span></p>
      <h3>Earlier exports</h3>
      <p v-if="!exports?.length" class="hint">None yet.</p>
      <ul><li v-for="x in exports" :key="x.batch"><a :href="`/api/manager/exports/${x.batch}`">{{ x.batch }}.csv</a>: {{ x.prices }} prices, {{ fmt(x.exportedAt) }}</li></ul>
    </section>
  </div>
</template>

<script setup lang="ts">
interface Row { id: number, vendorName: string, vendorInSap: number, materialId: string, description: string, price: string, currency: string, priceUnit: number, effectiveDate: string, reason: string, status: string, previousPrice: string | null, previousCurrency: string | null, previousPriceUnit: number | null, changePct: string | null, flagged: number, submittedAt: string, decidedAt: string | null, decisionReason: string | null, decidedBy: string | null, exportBatch: string | null }
const status = ref('pending')
const { data: rows, pending, refresh } = await useFetch<Row[]>('/api/manager/submissions', { query: { status } })
const { data: exports, refresh: refreshExports } = await useFetch<{ batch: string, exportedAt: string, prices: number }[]>('/api/manager/exports')
const checked = reactive<Record<number, boolean>>({})
const notes = reactive<Record<number, string>>({})
const msgs = reactive<Record<number, string>>({})
const busy = ref<number | null>(null)
const exportMsg = ref('')
const exportOk = ref(false)
const fmt = (t: string) => new Date(t).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })

async function decide(id: number, decision: 'approved' | 'rejected') {
  busy.value = id
  msgs[id] = ''
  try {
    await $fetch(`/api/manager/submissions/${id}`, { method: 'POST', body: { decision, reason: (notes[id] ?? '').trim(), reasonChecked: !!checked[id] } })
    await refresh()
  }
  catch (e) { msgs[id] = errorText(e) }
  finally { busy.value = null }
}

async function exportNow() {
  exportMsg.value = ''
  try {
    const r = await $fetch<{ batch: string, csv: string }>('/api/manager/exports', { method: 'POST' })
    const url = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${r.batch}.csv`
    a.click()
    URL.revokeObjectURL(url)
    exportOk.value = true
    exportMsg.value = `Exported ${r.batch}.csv.`
    await refreshExports()
  }
  catch (e) { exportOk.value = false; exportMsg.value = errorText(e) }
}
</script>
