import { ref, watch } from 'vue'

// A local choice lives only in this instance (one page load).
export function useEntryMode(auth, { timeoutMs = 8000 } = {}) {
  const mode = ref(auth.configured ? 'checking' : 'local')
  const timedOut = ref(false)
  let resolved = !auth.configured
  const timer = auth.configured ? setTimeout(() => {
    resolved = true; timedOut.value = true
    mode.value = auth.user.value ? 'cloud' : 'login'
  }, timeoutMs) : null
  const unwatch = watch([auth.user, auth.status], ([user, status], previous) => {
    if (!auth.configured) return
    if (user) { resolved = true; clearTimeout(timer); mode.value = 'cloud' }
    else if (status === 'ready' || previous?.[0]) {
      clearTimeout(timer)
      if (!resolved || previous?.[0]) mode.value = 'login'
      resolved = true
    }
  }, { immediate: true, flush: 'sync' })
  return { mode, timedOut, chooseLocal: () => { resolved = true; clearTimeout(timer); mode.value = 'local' },
    openCloud: () => { if (auth.user.value) mode.value = 'cloud' },
    showLogin: () => { mode.value = 'login' }, stop: () => { clearTimeout(timer); unwatch() } }
}
