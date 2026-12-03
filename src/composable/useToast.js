import { onScopeDispose, ref } from 'vue'

export function useToast() {
  const toasts = ref([]), timers = new Map()
  let nextId = 0
  function dismiss(id) {
    clearTimeout(timers.get(id)); timers.delete(id)
    toasts.value = toasts.value.filter(toast => toast.id !== id)
  }
  function show(key, params = {}, duration = 4000) {
    const id = ++nextId
    toasts.value.push({ id, key, params })
    timers.set(id, setTimeout(() => dismiss(id), duration))
    return id
  }
  function clear() { for (const id of timers.keys()) dismiss(id) }
  onScopeDispose(clear, true)
  return { toasts, show, dismiss, clear }
}
