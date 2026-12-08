<template>
  <div class="card" style="max-width: 460px; margin: 40px auto;">
    <h1>Sign in</h1>
    <form novalidate @submit.prevent="signIn">
      <p>
        <label for="email">Email</label>
        <input id="email" v-model.trim="email" type="email" autocomplete="username" required>
      </p>
      <p>
        <label for="password">Password</label>
        <input id="password" v-model="password" type="password" autocomplete="current-password" required>
      </p>
      <p aria-live="polite">
        <span v-if="error" class="msg bad" role="alert">{{ error }}</span>
      </p>
      <button type="submit" :disabled="busy || !email || !password">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
    </form>
    <p class="hint">Accounts are created by your administrator. Five wrong passwords in a row lock the account for 15 minutes.</p>
  </div>
</template>

<script setup lang="ts">
import type { Me } from '~/composables/useMe'

const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const me = useMe()

async function signIn() {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: { email: email.value, password: password.value } })
    me.value = await $fetch<Me>('/api/auth/me')
    await navigateTo(homeFor(me.value.user!.role))
  }
  catch (e) {
    error.value = errorText(e)
    password.value = ''
  }
  finally {
    busy.value = false
  }
}
</script>
