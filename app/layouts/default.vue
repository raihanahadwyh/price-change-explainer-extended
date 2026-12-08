<template>
  <div>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <span class="brand">Price Change Explainer</span>
      <nav v-if="me.user" aria-label="Main" class="row">
        <NuxtLink v-if="me.user.role === 'supplier'" to="/supplier">My prices</NuxtLink>
        <NuxtLink v-if="['item_manager', 'admin'].includes(me.user.role)" to="/manager">Approvals</NuxtLink>
        <NuxtLink v-if="['procurement', 'item_manager', 'admin'].includes(me.user.role)" to="/procurement">Products</NuxtLink>
        <NuxtLink v-if="me.user.role === 'admin'" to="/admin">Administration</NuxtLink>
      </nav>
      <span v-if="me.user" class="who">{{ me.user.name }} · {{ ROLE_NAMES[me.user.role] }}<template v-if="me.user.vendorName"> · {{ me.user.vendorName }}</template></span>
      <button v-if="me.user" class="secondary" type="button" @click="signOut">Sign out</button>
    </header>
    <main id="main">
      <slot />
    </main>
  </div>
</template>

<script setup lang="ts">
const me = useMe()
async function signOut() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  me.value = { user: null, setupNeeded: false }
  await navigateTo('/login')
}
</script>
