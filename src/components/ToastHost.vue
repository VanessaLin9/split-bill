<template>
  <!-- 提示條要讓螢幕閱讀器立刻唸出，所以用 alert / assertive，不用較慢的 status（PR #22）。 -->
  <div class="toast-host" role="alert" aria-live="assertive" aria-atomic="true">
    <button v-for="toast in toasts" :key="toast.id" type="button" class="toast-item" @click="$emit('dismiss', toast.id)">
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
