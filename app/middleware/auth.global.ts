import type { Me } from '~/composables/useMe'

// Sends people to setup, sign-in or their own start page. The server checks every request again (PR-7);
// this only decides which page to show.
const ACCESS: Record<string, string[]> = {
  '/supplier': ['supplier'],
  '/manager': ['item_manager', 'admin'],
  '/procurement': ['procurement', 'item_manager', 'admin'],
  '/admin': ['admin'],
}

export default defineNuxtRouteMiddleware(async (to) => {
  const me = useMe()
  me.value = await useRequestFetch()<Me>('/api/auth/me')
  if (me.value.setupNeeded) return to.path === '/setup' ? undefined : navigateTo('/setup')
  if (to.path === '/setup') return navigateTo('/')
  const user = me.value.user
  if (!user) return to.path === '/login' ? undefined : navigateTo('/login')
  if (to.path === '/login' || to.path === '/') return navigateTo(homeFor(user.role))
  const need = Object.entries(ACCESS).find(([p]) => to.path.startsWith(p))
  if (need && !need[1].includes(user.role)) return navigateTo(homeFor(user.role))
})
