<template>
  <div>
    <h1>Why did this product's cost change?</h1>
    <div class="grid card">
      <p>
        <label for="product">Product</label>
        <select id="product" v-model="productId">
          <option v-for="p in products" :key="p.id" :value="p.id">{{ p.description }} ({{ p.id.replace(/^0+/, '') }})</option>
        </select>
      </p>
      <p>
        <label for="date">Cost as of <span class="hint">(approved prices effective on or before this date)</span></label>
        <input id="date" v-model="date" type="date">
      </p>
    </div>

    <p v-if="pending" class="hint" role="status">Re-costing…</p>
    <p v-else-if="loadError" class="msg bad" role="alert">{{ loadError }}</p>
    <template v-else-if="c">
      <div class="stats">
        <div class="stat"><span>Last year (FY2025 sheet)</span><b>{{ c.totals.old ?? '-' }} MYR</b></div>
        <div class="stat"><span>Today in SAP ({{ c.totals.sapCostingDate }})</span><b>{{ c.totals.sap }} MYR</b>
          <span :class="c.totals.reproducesSap ? 'hint' : 'up'">{{ c.totals.reproducesSap ? `✓ re-costing reproduces it (${c.totals.reproducedSap})` : `re-costing gives ${c.totals.reproducedSap}` }}</span></div>
        <div class="stat"><span>With approved prices ({{ c.date }})</span><b>{{ c.totals.new }} MYR</b>
          <span :class="cls(c.totals.changeVsSap)">{{ sign(c.totals.changeVsSap) }} MYR ({{ sign(c.totals.changeVsSapPct) }}%) vs SAP today</span></div>
        <div v-if="c.totals.changeVsOld" class="stat"><span>Compared with last year</span><b :class="cls(c.totals.changeVsOld)">{{ sign(c.totals.changeVsOld) }} MYR</b>
          <span>{{ sign(c.totals.changeVsOldPct!) }}%</span></div>
      </div>

      <h2>Items that changed (vs SAP today)</h2>
      <p v-if="!changed.length" class="hint">No item changed: no approved price is in effect on {{ c.date }} for this product. Try a later date, or approve some submissions.</p>
      <div v-else class="table-wrap">
        <table>
          <caption class="sr-only">Items whose cost changed, largest first</caption>
          <thead><tr><th scope="col">Item</th><th scope="col" class="num">Qty</th><th scope="col" class="num">FY2025</th><th scope="col" class="num">SAP today</th><th scope="col" class="num">New</th><th scope="col" class="num">Contribution (MYR)</th><th scope="col" aria-hidden="true" /></tr></thead>
          <tbody>
            <tr v-for="l in changed" :key="l.component">
              <td>{{ l.description }} <span class="hint">{{ l.component.replace(/^0+/, '') }}</span></td>
              <td class="num">{{ l.qty }}</td>
              <td class="num">{{ l.oldUnit ?? '-' }}</td>
              <td class="num">{{ l.sapUnit }}</td>
              <td class="num">{{ l.newUnit }}</td>
              <td class="num" :class="l.direction">{{ sign(l.contributionVsSap) }}</td>
              <td aria-hidden="true" style="min-width: 110px;"><span class="bar" :style="{ width: barWidth(l.contributionVsSap), background: l.direction === 'up' ? '#c0392b' : '#1e8449' }" /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Reasons</h2>
      <button type="button" :disabled="explaining || !changed.length" @click="explain">{{ explaining ? `Asking the AI… ${elapsed} s` : 'Explain the change' }}</button>
      <p v-if="explaining" class="hint" role="status">Collecting the submitted reasons and checking the answer. This takes up to 30 seconds; if the AI is slow, you get the answer without it.</p>
      <p v-if="explainError" class="msg bad" role="alert">{{ explainError }}</p>
      <div v-if="answer" class="card" aria-live="polite">
        <p v-if="!answer.usedAi" class="msg warn">AI not used: {{ answer.fallbackReason }}. The reasons are grouped by keyword below.</p>
        <p v-if="answer.headline"><b>Summary (AI):</b> {{ answer.headline }}</p>
        <div v-for="t in answer.themes" :key="t.theme + t.direction">
          <h3>{{ t.theme[0]!.toUpperCase() + t.theme.slice(1) }} ({{ t.direction }})</h3>
          <p v-if="t.explanation">{{ t.explanation }}</p>
          <ul>
            <li v-for="r in t.evidence" :key="r.id">
              {{ r.componentName }}: <b>{{ r.supplier }}</b>, from {{ r.effectiveDate }}<template v-if="r.changePct">, price {{ sign(r.changePct) }}%</template>
              <blockquote>{{ r.text }}</blockquote>
              <span class="src">Submission {{ r.id }} · submitted {{ fmt(r.submittedAt) }}</span>
              <span v-if="r.label !== 'ok'" class="badge pending">{{ r.label }}: {{ r.note }}</span>
            </li>
          </ul>
        </div>
        <template v-if="answer.unexplained.length">
          <h3>Changes no reason accounts for</h3>
          <ul><li v-for="u in answer.unexplained" :key="u.component">{{ u.description }} ({{ sign(u.contribution) }} MYR): {{ u.why }}</li></ul>
        </template>
        <template v-if="answer.warnings.length">
          <h3>Check before answering the customer</h3>
          <ul><li v-for="w in answer.warnings" :key="w.id">{{ w.componentName }}, {{ w.supplier }} (submission {{ w.id }}): "{{ w.text }}": {{ w.note }}</li></ul>
        </template>
        <details v-if="answer.problems.length"><summary>Checks on the AI answer ({{ answer.problems.length }})</summary><ul><li v-for="p in answer.problems" :key="p">{{ p }}</li></ul></details>
        <p class="hint">Numbers are calculated by the system from the SAP exports, the Old Product Bom sheets and approved submissions; the AI only groups and summarises the quoted reasons<template v-if="answer.model"> (model {{ answer.model }}, prompt {{ answer.promptVersion }}, {{ answer.seconds.toFixed(1) }} s)</template>.</p>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
interface Line { component: string, description: string, qty: string, oldUnit: string | null, sapUnit: string, newUnit: string, direction: string, contributionVsSap: string }
interface Compare { product: { id: string, description: string }, date: string, totals: { old: string | null, sap: string, sapCostingDate: string, reproducedSap: string, reproducesSap: boolean, new: string, changeVsSap: string, changeVsSapPct: string, changeVsOld: string | null, changeVsOldPct: string | null }, lines: Line[] }
interface Reason { id: string, componentName: string, supplier: string, effectiveDate: string, submittedAt: string, changePct: string | null, label: string, note: string, text: string }
interface Answer { usedAi: boolean, fallbackReason: string, model: string | null, promptVersion: string, seconds: number, headline: string, themes: { theme: string, direction: string, explanation: string, evidence: Reason[] }[], unexplained: { component: string, description: string, contribution: string, why: string }[], warnings: Reason[], problems: string[] }

const { data: products } = await useFetch<{ id: string, description: string }[]>('/api/procurement/products')
const productId = ref(products.value?.[0]?.id ?? '')
const date = ref(new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10))
const { data: c, pending, error } = await useFetch<Compare>(() => `/api/procurement/products/${productId.value}`, { query: { date }, watch: [productId, date] })
const loadError = computed(() => (error.value ? errorText(error.value) : ''))
const changed = computed(() => (c.value?.lines ?? []).filter(l => l.direction !== 'same').sort((a, b) => Math.abs(Number(b.contributionVsSap)) - Math.abs(Number(a.contributionVsSap))))
const maxAbs = computed(() => Math.max(0.0001, ...changed.value.map(l => Math.abs(Number(l.contributionVsSap)))))
const answer = ref<Answer | null>(null)
const explaining = ref(false)
const explainError = ref('')
const elapsed = ref(0)
watch([productId, date], () => { answer.value = null })

const sign = (v: string) => (Number(v) > 0 ? `+${v}` : v)
const cls = (v: string) => (Number(v) > 0 ? 'up' : Number(v) < 0 ? 'down' : '')
const barWidth = (v: string) => `${Math.round(Math.abs(Number(v)) / maxAbs.value * 100)}px`
const fmt = (t: string) => new Date(t).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })

async function explain() {
  explaining.value = true
  explainError.value = ''
  elapsed.value = 0
  const timer = setInterval(() => elapsed.value++, 1000)
  try {
    answer.value = await $fetch<Answer>(`/api/procurement/products/${productId.value}/explain`, { method: 'POST', body: { date: date.value } })
  }
  catch (e) { explainError.value = errorText(e) }
  finally { clearInterval(timer); explaining.value = false }
}
</script>
