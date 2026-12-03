import { computed, ref, watch } from 'vue'
import { lazyCloudStore } from '../lib/lazyCloudStore'
import { isAdminUser } from '../config/admin'

export function useAccessAdmin(auth, { store = lazyCloudStore } = {}) {
  const rows = ref([]), error = ref(''), loading = ref(false), busy = ref('')
  const pendingCount = computed(() => rows.value.filter(row => row.status === 'pending').length)
  let unsubscribe, generation = 0, failedAction
  function start() {
    const token = ++generation
    unsubscribe?.(); rows.value = []; error.value = ''; busy.value = ''; failedAction = null
    loading.value = isAdminUser(auth.user.value)
    if (!loading.value) return
    unsubscribe = store.subscribeAccessList(value => {
      if (token !== generation) return
      rows.value = value; loading.value = false
      if (!failedAction) error.value = ''
    }, cause => {
      if (token !== generation) return
      loading.value = false; error.value = cause.code || cause.message
    })
  }
  async function decide(uid, status) {
    if (!isAdminUser(auth.user.value) || busy.value) return
    const token = generation, user = auth.user.value
    busy.value = uid; error.value = ''; failedAction = null
    try {
      await store.setAccessStatus(uid, status, user)
      // A successful action must be visible even if the list listener is delayed.
      const decidedAt = new Date()
      if (token === generation) rows.value = rows.value.map(row => row.uid === uid
        ? { ...row, status, decidedBy: user.uid, decidedAt: { toDate: () => decidedAt } } : row)
    }
    catch (cause) { if (token === generation) { error.value = cause.code || cause.message; failedAction = [uid, status] } }
    finally { if (token === generation) busy.value = '' }
  }
  const unwatch = watch(auth.user, start, { immediate: true, flush: 'sync' })
  return { rows, error, loading, busy, pendingCount, decide,
    retry: () => failedAction ? decide(...failedAction) : start(),
    stop: () => { ++generation; unwatch(); unsubscribe?.() } }
}
