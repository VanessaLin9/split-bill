import { computed, ref, watch } from 'vue'
import { isAdminUser } from '../config/admin'
import { lazyCloudStore } from '../lib/lazyCloudStore'

export function accessAllowed(status, denied, admin = false) {
  return admin || status === 'approved' || (!denied && ['none', 'pending', 'error'].includes(status))
}

export function useAccess(auth, { store = lazyCloudStore, timeoutMs = 8000 } = {}) {
  const status = ref('loading'), denied = ref(false), error = ref(''), busy = ref(false)
  const isAdmin = computed(() => isAdminUser(auth.user.value))
  const cloudUser = computed(() => auth.configured && accessAllowed(status.value, denied.value, isAdmin.value) ? auth.user.value : null)
  const blocked = computed(() => !!auth.user.value && status.value !== 'loading' && !cloudUser.value)
  let unsubscribe, timer, generation = 0
  function markDenied(cause) {
    if (cause?.code !== 'permission-denied' || !auth.user.value || isAdmin.value || status.value === 'approved') return false
    denied.value = true
    return true
  }
  function listen(user) {
    const token = ++generation
    unsubscribe?.(); clearTimeout(timer); error.value = ''; busy.value = false
    if (!user || !auth.configured) { status.value = 'none'; return }
    if (isAdminUser(user)) { status.value = 'approved'; return }
    status.value = 'loading'
    const fail = cause => {
      if (token !== generation) return
      clearTimeout(timer); status.value = 'error'; error.value = cause.code || cause.message || String(cause)
    }
    timer = setTimeout(() => fail(new Error('access/timeout')), timeoutMs)
    unsubscribe = store.subscribeAccess(user.uid, (value, metadata = {}) => {
      if (token !== generation || metadata.hasPendingWrites || (metadata.fromCache && globalThis.navigator?.onLine !== false)) return
      clearTimeout(timer); error.value = ''
      const next = value?.status || 'none'
      if (!['none', 'pending', 'approved', 'rejected', 'suspended'].includes(next)) { fail(new Error('access/invalid-status')); return }
      status.value = next
      if (next === 'approved') denied.value = false
    }, fail)
  }
  const unwatch = watch(auth.user, user => {
    listen(user); denied.value = false
  }, { immediate: true, flush: 'sync' })
  async function request() {
    if (!auth.user.value || status.value !== 'none' || busy.value) return
    const token = generation, user = auth.user.value
    busy.value = true; error.value = ''
    try { await store.requestAccess(user) }
    catch (cause) { if (token === generation) error.value = cause.code || cause.message }
    finally { if (token === generation) busy.value = false }
  }
  return { status, denied, error, busy, isAdmin, cloudUser, blocked, markDenied, request,
    retry: () => listen(auth.user.value), stop: () => { ++generation; unwatch(); unsubscribe?.(); clearTimeout(timer) } }
}
