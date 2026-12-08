export interface Me {
  user: { id: number, email: string, name: string, role: 'supplier' | 'item_manager' | 'procurement' | 'admin', vendorId: string | null, vendorName: string | null, isDemo: boolean } | null
  setupNeeded: boolean
}
export const useMe = () => useState<Me>('me', () => ({ user: null, setupNeeded: false }))

export const ROLE_NAMES: Record<string, string> = { supplier: 'Supplier', item_manager: 'Item manager', procurement: 'Procurement', admin: 'Administrator' }

export function homeFor(role: string) {
  return { supplier: '/supplier', item_manager: '/manager', procurement: '/procurement', admin: '/admin' }[role] ?? '/login'
}

/** Plain-language message from a failed $fetch */
export function errorText(e: unknown): string {
  const err = e as { data?: { statusMessage?: string, message?: string }, statusMessage?: string, message?: string }
  return err?.data?.statusMessage || err?.statusMessage || err?.data?.message || 'Something went wrong. Please try again.'
}
