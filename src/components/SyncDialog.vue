<template>
  <div v-if="plan || busy" class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" @keydown.esc.stop="cancel">
    <section role="dialog" aria-modal="true" aria-labelledby="sync-dialog-title" tabindex="-1" ref="panel" class="max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-md rounded-2xl bg-slate-900 border border-white/20 p-6 text-white shadow-xl" @keydown.tab="trapFocus">
      <h2 id="sync-dialog-title" class="text-lg font-semibold mb-3">{{ t(busy ? 'cloudLoading' : currencyStep ? 'uploadCurrencyTitle' : 'migrationTitle') }}</h2>
      <p v-if="quotaMessage" role="status" class="text-sm text-amber-200 mb-3">{{ quotaMessage }}</p>
      <template v-if="currencyStep && !busy">
        <p class="text-sm text-blue-100 mb-4" aria-live="polite">{{ summary }}</p>
        <label for="upload-main-currency" class="block text-sm mb-2">{{ t('mainCurrency') }}</label>
        <AppSelect id="upload-main-currency" :aria-label="t('mainCurrency')" v-model="mainCurrency" :options="SUPPORTED_CURRENCIES.map(code => ({ value: code, label: `${t('currency' + code)} (${code})`, disabled: getOfficialRate(code, plan.data.trip) === null }))" class="w-full mb-3" />
        <p class="text-sm text-blue-100 mb-3">{{ t('uploadCurrencyHelp') }}</p>
        <p v-if="missingRate" role="alert" class="text-sm text-amber-200 mb-3">{{ t('uploadRateRequired') }}</p>
        <p class="text-xs text-white/60 mb-4">{{ t('localPreserved') }}</p>
        <div class="flex gap-2">
          <button class="min-h-11 flex-1 rounded-lg border border-white/20 px-3" @click="cancel">{{ t('cancel') }}</button>
          <button :disabled="missingRate" class="min-h-11 flex-1 rounded-lg bg-blue-600 px-3 disabled:opacity-50" @click="confirmUpload">{{ t('uploadConfirm') }}</button>
        </div>
      </template>
      <template v-else-if="plan && !busy">
        <p class="text-sm text-blue-100 mb-5">{{ t(messages[plan.type]) }}</p>
        <p class="text-xs text-white/60 mb-4">{{ t('localPreserved') }}</p>
        <div class="flex flex-col gap-2">
          <button v-for="choice in choices" :key="choice.value" :disabled="!!quotaMessage && ['new', 'upload'].includes(choice.value)" class="rounded-lg border border-white/20 bg-white/10 px-3 py-3 text-sm text-left hover:bg-white/20" @click="$emit('choose', choice.value)">{{ t(choice.label) }}</button>
        </div>
      </template>
    </section>
  </div>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { SUPPORTED_CURRENCIES } from '../config/currencies'
import { getOfficialRate } from '../lib/fx'
import { currencySummary, defaultMainCurrency } from '../lib/uploadCurrency'
const props = defineProps({ quotaMessage: String, plan: Object, busy: Boolean, t: Function })
const emit = defineEmits(['choose'])
const panel = ref(null)
const mainCurrency = ref('TWD')
const currencyStep = computed(() => props.plan?.type === 'upload-currency')
watch(() => props.plan, plan => {
  if (plan?.type === 'upload-currency') {
    mainCurrency.value = defaultMainCurrency(plan.data.trip)
  }
  if (plan) nextTick(() => panel.value?.focus?.())
}, { immediate: true })
const missingRate = computed(() => currencyStep.value && getOfficialRate(mainCurrency.value, props.plan.data.trip) === null)
const summary = computed(() => {
  if (!currencyStep.value) return ''
  return Object.entries(currencySummary(props.plan.data.trip)).filter(([, count]) => count).map(([code, count]) =>
    props.t('uploadCurrencyCount').replace('{count}', count).replace('{currency}', props.t(code === 'unmarked' ? 'currencyUnmarked' : 'currency' + code))).join(props.t('currencySummarySeparator')) || props.t('noExpenses')
})
function cancel() {
  if (props.busy || !currencyStep.value) return
  emit('choose', 'cancel')
}
function confirmUpload() {
  if (!missingRate.value && !props.busy) emit('choose', 'confirm-upload', mainCurrency.value)
}
const messages = { 'needs-upload-prompt': 'uploadPrompt', 'conflict-prompt': 'conflictPrompt', 'new-upload-prompt': 'newUploadPrompt' }
const choices = computed(() => dialogChoices(props.plan?.type).filter(choice => choice.value !== 'overwrite' || props.plan?.canOverwrite !== false))
let previousFocus, previousOverflow
watch(() => !!props.plan || props.busy, open => {
  if (open) {
    previousFocus = globalThis.document?.activeElement
    if (globalThis.document?.body) {
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    nextTick(() => panel.value?.focus?.())
  } else restoreFocus()
}, { immediate: true })
function restoreFocus() {
  if (globalThis.document?.body && previousOverflow !== undefined) document.body.style.overflow = previousOverflow
  previousFocus?.focus?.()
}
onUnmounted(restoreFocus)
function trapFocus(event) {
  const buttons = panel.value.querySelectorAll('button:not(:disabled), select:not(:disabled)')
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
  return [{ value: 'upload', label: 'uploadChoice' }, { value: 'later', label: 'notNow' }]
}
</script>
