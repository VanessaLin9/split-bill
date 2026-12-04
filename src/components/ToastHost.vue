<template>
  <div class="toast-host fixed inset-x-0 bottom-0 z-[110] flex flex-col items-center gap-2 pointer-events-none" role="status" aria-live="polite" aria-atomic="true">
    <button v-for="toast in toasts" :key="toast.id" type="button" class="pointer-events-auto flex min-h-11 w-full max-w-md items-center justify-between gap-4 rounded-xl border border-white/20 bg-slate-800 px-4 py-3 text-left text-white shadow-xl" @click="$emit('dismiss', toast.id)">
      <span class="break-words min-w-0">{{ message(toast) }}</span><span class="shrink-0" :aria-label="t('close')">×</span>
    </button>
  </div>
</template>
<script setup>
const props = defineProps({ toasts: Array, t: Function })
defineEmits(['dismiss'])
function message(toast) {
  return Object.entries(toast.params).reduce((text, [key, value]) => text.replace(`{${key}}`, value || props.t('untitled')), props.t(toast.key))
}
</script>
<style scoped>
.toast-host { padding: 1rem max(1rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left)); }
</style>
