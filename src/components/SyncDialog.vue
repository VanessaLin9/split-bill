<template>
  <div v-if="plan || busy" class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="sync-dialog-title" tabindex="-1" ref="panel" class="w-full max-w-md rounded-2xl bg-slate-900 border border-white/20 p-6 text-white shadow-xl" @keydown.tab="trapFocus">
      <h2 id="sync-dialog-title" class="text-lg font-semibold mb-3">{{ t(busy ? 'cloudLoading' : 'migrationTitle') }}</h2>
      <template v-if="plan && !busy">
        <p class="text-sm text-blue-100 mb-5">{{ t(messages[plan.type]) }}</p>
        <p class="text-xs text-white/60 mb-4">{{ t('localPreserved') }}</p>
        <div class="flex flex-col gap-2">
          <button v-for="choice in choices" :key="choice.value" class="rounded-lg border border-white/20 bg-white/10 px-3 py-3 text-sm text-left hover:bg-white/20" @click="$emit('choose', choice.value)">{{ t(choice.label) }}</button>
        </div>
      </template>
    </section>
  </div>
</template>
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
const props = defineProps({ plan: Object, busy: Boolean, t: Function })
defineEmits(['choose'])
const panel = ref(null)
const messages = { 'needs-upload-prompt': 'uploadPrompt', 'conflict-prompt': 'conflictPrompt', 'new-upload-prompt': 'newUploadPrompt' }
const choices = computed(() => dialogChoices(props.plan?.type).filter(choice => choice.value !== 'overwrite' || props.plan?.canOverwrite !== false))
let previousFocus
watch(() => !!props.plan || props.busy, open => {
  if (open) {
    previousFocus = globalThis.document?.activeElement
    nextTick(() => panel.value?.focus())
  } else previousFocus?.focus()
}, { immediate: true })
function trapFocus(event) {
  const buttons = panel.value.querySelectorAll('button')
  if (!buttons.length) { event.preventDefault(); return }
  if (event.shiftKey && (document.activeElement === buttons[0] || document.activeElement === panel.value)) {
    event.preventDefault(); buttons[buttons.length - 1].focus()
  } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
    event.preventDefault(); buttons[0].focus()
  }
}
</script>
<script>
export function dialogChoices(type) {
  if (type === 'conflict-prompt') return [
    { value: 'cloud', label: 'useCloud' }, { value: 'overwrite', label: 'overwriteCloud' }, { value: 'new', label: 'uploadAsNew' },
  ]
  if (type === 'new-upload-prompt') return [
    { value: 'new', label: 'uploadAsNew' }, { value: 'skip', label: 'skipLocal' },
  ]
  return [{ value: 'upload', label: 'uploadLocal' }, { value: 'later', label: 'notNow' }]
}
</script>
