<template>
  <!-- Esc 不可傳到外層彈窗；處理中忽略關閉，避免刪除已送出卻看起來取消成功（PR #22）。 -->
  <div v-if="open" class="dialog-overlay z-[70]" @keydown.esc.stop="onEsc">
    <section ref="panel" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1" class="dialog-panel max-w-md overflow-y-auto p-6" @keydown.tab="trapFocus">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 class="min-w-0 break-words text-lg font-semibold text-ink">{{ title }}</h2>
        <button type="button" class="dialog-close" :disabled="busy" :aria-label="t('close')" @click="cancel">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <p class="mb-5 break-words text-ink">{{ message }}</p>
      <p v-if="error" role="alert" class="mb-4 break-words text-danger">{{ errorText }}</p>
      <div class="dialog-actions">
        <button class="btn btn-text" :disabled="busy" @click="cancel">{{ t('cancel') }}</button>
        <button class="btn btn-danger" :disabled="busy" @click="confirm">{{ confirmLabel || t('confirm') }}</button>
      </div>
    </section>
  </div>
</template>
<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { isComposeKey, restoreDialogFocus, trapDialogFocus } from './dialogFocus'
const props = defineProps({ open: Boolean, title: String, message: String, busy: Boolean, error: String, confirmLabel: String, t: Function })
const emit = defineEmits(['confirm', 'cancel'])
const panel = ref(null)
let previousFocus, previousOverflow, locked = false, confirming = false
const errorText = computed(() => {
  if (!props.error) return ''
  // 錯誤碼仍顯示既有失敗句；完整句子（例如額度說明）直接顯示原因（重新設計 4/4）。
  return /[\s\u4e00-\u9fff]/.test(props.error) ? props.error : props.t('accessWriteError')
})
function onEsc(event) {
  if (isComposeKey(event)) return
  cancel()
}
function cancel() {
  if (!props.busy) emit('cancel')
}
function confirm() {
  if (props.busy || confirming) return
  confirming = true
  emit('confirm')
  nextTick(() => { if (!props.busy) confirming = false })
}
function trapFocus(event) { trapDialogFocus(event, panel.value) }
function release() {
  if (!locked) return
  if (globalThis.document?.body && previousOverflow !== undefined) document.body.style.overflow = previousOverflow
  locked = false
  previousFocus?.focus?.()
}
watch(() => props.busy, busy => {
  if (!busy) confirming = false
  if (props.open) nextTick(() => restoreDialogFocus(panel.value))
})
watch(() => props.open, open => {
  if (!open) { confirming = false; release(); return }
  previousFocus = globalThis.document?.activeElement
  if (globalThis.document?.body) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  locked = true
  nextTick(() => panel.value?.focus?.())
}, { immediate: true })
onUnmounted(release)
</script>
