<template>
  <!-- Esc 不可傳到外層彈窗；處理中忽略關閉，避免刪除已送出卻看起來取消成功（PR #22）。 -->
  <div v-if="open" class="dialog-overlay z-[70]" @keydown.esc.stop="cancel">
    <section role="dialog" aria-modal="true" :aria-label="title" class="dialog-panel max-w-md p-6">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-ink">{{ title }}</h2>
        <button type="button" class="dialog-close" :disabled="busy" :aria-label="t('close')" @click="cancel">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <p class="mb-5 break-words text-ink">{{ message }}</p>
      <p v-if="error" role="alert" class="mb-4 text-danger">{{ t('accessWriteError') }}</p>
      <div class="flex justify-end gap-4">
        <button class="btn btn-text" :disabled="busy" @click="cancel">{{ t('cancel') }}</button>
        <button class="btn btn-danger" :disabled="busy" @click="$emit('confirm')">{{ t('confirm') }}</button>
      </div>
    </section>
  </div>
</template>
<script setup>
const props = defineProps({ open: Boolean, title: String, message: String, busy: Boolean, error: String, t: Function })
const emit = defineEmits(['confirm', 'cancel'])
function cancel() { if (!props.busy) emit('cancel') }
</script>
