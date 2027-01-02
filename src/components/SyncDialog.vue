<template>
  <div v-if="plan || busy" class="dialog-overlay z-50" @keydown.esc.stop="cancel">
    <section role="dialog" aria-modal="true" aria-labelledby="sync-dialog-title" tabindex="-1" ref="panel" class="dialog-panel max-h-[calc(100dvh-2rem)] overflow-y-auto max-w-md p-6" @keydown.tab="trapFocus">
      <div class="mb-3 flex items-center justify-between gap-3">
        <h2 id="sync-dialog-title" class="text-lg font-semibold text-ink">{{ t(busy ? 'cloudLoading' : currencyStep ? 'uploadCurrencyTitle' : 'migrationTitle') }}</h2>
        <!-- 詢問上傳／衝突時只能選既有選項；× 只出現在選幣別步驟（PR #22）。 -->
        <button v-if="!busy && currencyStep" type="button" class="dialog-close" :aria-label="t('close')" @click="cancel">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <p v-if="quotaMessage" role="status" class="text-sm text-danger mb-3">{{ quotaMessage }}</p>
      <template v-if="currencyStep && !busy">
        <p class="text-sm text-mute mb-4" aria-live="polite">{{ summary }}</p>
        <label for="upload-main-currency" class="block text-sm mb-2 text-ink">{{ t('mainCurrency') }}</label>
        <AppSelect id="upload-main-currency" :aria-label="t('mainCurrency')" v-model="mainCurrency" :options="SUPPORTED_CURRENCIES.map(code => ({ value: code, label: `${t('currency' + code)} (${code})`, matchLabel: `${t('currency' + code)} (${code})`, disabled: getOfficialRate(code, plan.data.trip) === null }))" class="w-full mb-3" />
        <p class="text-sm text-mute mb-3">{{ t('uploadCurrencyHelp') }}</p>
        <p v-if="missingRate" role="alert" class="text-sm text-danger mb-3">{{ t('uploadRateRequired') }}</p>
        <p class="text-xs text-mute mb-4">{{ t('localPreserved') }}</p>
        <div class="flex gap-2">
          <button class="btn btn-secondary min-h-11 flex-1" @click="cancel">{{ t('cancel') }}</button>
          <button :disabled="missingRate" class="btn btn-primary min-h-11 flex-1" @click="confirmUpload">{{ t('uploadConfirm') }}</button>
        </div>
      </template>
      <template v-else-if="plan && !busy">
        <p class="text-sm text-mute mb-5">{{ t(messages[plan.type]) }}</p>
        <p class="text-xs text-mute mb-4">{{ t('localPreserved') }}</p>
        <div class="flex flex-col gap-2">
          <button v-for="choice in choices" :key="choice.value" :disabled="!!quotaMessage && ['new', 'upload'].includes(choice.value)" class="btn btn-secondary w-full justify-start text-sm" @click="$emit('choose', choice.value)">{{ t(choice.label) }}</button>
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
