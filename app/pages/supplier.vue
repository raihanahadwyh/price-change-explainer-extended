<template>
  <div>
    <h1>My prices</h1>
    <p v-if="me.user?.vendorName">Supplier: <b>{{ me.user.vendorName }}</b>. You can only see and change prices for the items you supply.</p>

    <section class="card" aria-labelledby="new">
      <h2 id="new">Submit a new price</h2>
      <form novalidate @submit.prevent="submit">
        <div class="grid">
          <p>
            <label for="item">Item</label>
            <select id="item" v-model="form.materialId" :aria-invalid="!!errors.materialId" @change="prefill">
              <option value="" disabled>Choose an item</option>
              <option v-for="i in items" :key="i.id" :value="i.id">{{ i.description }} ({{ i.id.replace(/^0+/, '') }})</option>
            </select>
            <span v-if="current" class="hint">Current price: {{ current.price }} {{ current.currency }} per {{ current.priceUnit }} (from {{ current.since }}, {{ current.from }})</span>
            <span v-if="errors.materialId" class="msg bad">{{ errors.materialId }}</span>
          </p>
          <p>
            <label for="price">New price</label>
            <input id="price" v-model.trim="form.price" inputmode="decimal" placeholder="12.50" :aria-invalid="!!errors.price" aria-describedby="price-hint">
            <span id="price-hint" class="hint">Up to 4 decimals.</span>
            <span v-if="errors.price" class="msg bad">{{ errors.price }}</span>
          </p>
          <p>
            <label for="currency">Currency</label>
            <select id="currency" v-model="form.currency"><option v-for="c in ['MYR', 'USD', 'EUR', 'CNY']" :key="c">{{ c }}</option></select>
          </p>
          <p>
            <label for="per">Price per</label>
            <select id="per" v-model.number="form.priceUnit"><option :value="1">1 unit</option><option :value="100">100 units</option><option :value="1000">1000 units</option></select>
          </p>
          <p>
            <label for="date">Effective date</label>
            <input id="date" v-model="form.effectiveDate" type="date" :min="today" :aria-invalid="!!errors.effectiveDate">
            <span v-if="errors.effectiveDate" class="msg bad">{{ errors.effectiveDate }}</span>
          </p>
        </div>
        <p>
          <label for="reason">Reason for the change <span class="hint">(required: what changed in your costs, for example "aluminium ingot price up 8% since June")</span></label>
          <textarea id="reason" v-model="form.reason" maxlength="500" :aria-invalid="!!errors.reason" />
          <span v-if="errors.reason" class="msg bad">{{ errors.reason }}</span>
        </p>
        <p aria-live="polite">
          <span v-if="result" :class="['msg', result.flagged ? 'warn' : 'ok']" role="status">{{ result.text }}</span>
          <span v-if="error" class="msg bad" role="alert">{{ error }}</span>
        </p>
        <button type="submit" :disabled="busy">{{ busy ? 'Sending…' : 'Submit price' }}</button>
      </form>
    </section>

    <section aria-labelledby="hist">
      <h2 id="hist">My submissions</h2>
      <p v-if="pending" class="hint">Loading…</p>
      <p v-else-if="!history?.length" class="hint">You have not submitted any prices yet.</p>
      <div v-else class="table-wrap">
        <table>
          <caption class="sr-only">Your price submissions, newest first</caption>
          <thead><tr><th scope="col">Submitted</th><th scope="col">Item</th><th scope="col" class="num">Price</th><th scope="col">Effective</th><th scope="col">Reason</th><th scope="col">Status</th></tr></thead>
          <tbody>
            <tr v-for="s in history" :key="s.id">
              <td>{{ fmtTime(s.submittedAt) }}</td>
              <td>{{ s.description }}</td>
              <td class="num">{{ s.price }} {{ s.currency }} / {{ s.priceUnit }}<br><span v-if="s.changePct !== null" :class="Number(s.changePct) > 0 ? 'up' : 'down'">{{ Number(s.changePct) > 0 ? '+' : '' }}{{ s.changePct }}%</span></td>
              <td>{{ s.effectiveDate }}</td>
              <td>{{ s.reason }}</td>
              <td>
                <span :class="['badge', s.status]">{{ s.status }}</span>
                <span v-if="s.flagged" class="badge flag">large change</span>
                <div v-if="s.decisionReason" class="hint">{{ s.decisionReason }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
interface Item { id: string, description: string, latest: { price: string, currency: string, priceUnit: number, from: string, since: string } | null }
interface Sub { id: number, description: string, price: string, currency: string, priceUnit: number, effectiveDate: string, reason: string, status: string, changePct: string | null, flagged: number, submittedAt: string, decisionReason: string | null }
const me = useMe()
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)
const { data: items } = await useFetch<Item[]>('/api/supplier/items')
const { data: history, pending, refresh } = await useFetch<Sub[]>('/api/supplier/submissions')
const form = reactive({ materialId: '', price: '', currency: 'MYR', priceUnit: 1, effectiveDate: today, reason: '' })
const errors = ref<Record<string, string>>({})
const busy = ref(false)
const error = ref('')
const result = ref<{ text: string, flagged: boolean } | null>(null)
const current = computed(() => items.value?.find(i => i.id === form.materialId)?.latest ?? null)
const fmtTime = (t: string) => new Date(t).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'medium', timeStyle: 'short' })

function prefill() {
  if (current.value) { form.currency = current.value.currency; form.priceUnit = current.value.priceUnit }
}

// The same rules as the server (which checks again)
function validate() {
  const e: Record<string, string> = {}
  if (!form.materialId) e.materialId = 'Choose an item.'
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(form.price) || Number(form.price) <= 0) e.price = 'Enter the price as a number with up to 4 decimals, for example 12.50.'
  if (!form.effectiveDate || form.effectiveDate < today) e.effectiveDate = 'The effective date cannot be in the past.'
  if (form.reason.trim().length < 5) e.reason = 'Give the reason for the change (at least 5 characters).'
  errors.value = e
  return Object.keys(e).length === 0
}

async function submit() {
  result.value = null
  error.value = ''
  if (!validate()) return
  busy.value = true
  try {
    const r = await $fetch<{ id: number, flagged: boolean, changePct: string | null }>('/api/supplier/submissions', { method: 'POST', body: { ...form, reason: form.reason.trim() } })
    result.value = {
      flagged: r.flagged,
      text: r.flagged
        ? `Submitted. This is a change of ${r.changePct}% from your latest price, so it is flagged for the item manager to check.`
        : `Submitted${r.changePct !== null ? ` (${Number(r.changePct) > 0 ? '+' : ''}${r.changePct}%)` : ''}. The item manager will approve or reject it.`,
    }
    form.price = ''
    form.reason = ''
    await refresh()
  }
  catch (e) { error.value = errorText(e) }
  finally { busy.value = false }
}
</script>
