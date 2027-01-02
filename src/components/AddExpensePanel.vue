<template>
  <div class="min-w-0">
    <form class="card mobile-log-card" @submit.prevent="$emit('submit')" @keydown.enter="guardCompose">
      <fieldset :disabled="readOnly" class="min-w-0">
        <div class="mobile-amount-head">
          <label class="text-sm text-mute" for="mobile-amount">{{ t('amount') }}</label>
          <AppSelect class="app-select-inline shrink-0" :aria-label="t('currency')" :model-value="currency" @update:model-value="$emit('update:currency', $event)" :disabled="readOnly" :options="currencyOptions(t)" />
        </div>
        <div class="mobile-amount-row">
          <span class="mobile-amount-symbol" aria-hidden="true">{{ symbol }}</span>
          <input
            id="mobile-amount"
            :value="amount"
            @input="$emit('update:amount', $event.target.value)"
            :aria-label="t('amount')" inputmode="decimal"
            type="number"
            :step="CURRENCIES[currency] === 0 ? 1 : 0.01" min="0"
            placeholder="0"
            class="mobile-amount-input"
            :style="{ '--mobile-amount-size': amountSize }"
          />
        </div>
        <div v-if="currency !== trip.baseCurrency" class="mt-2 text-sm text-mute space-y-1" aria-live="polite">
          <p v-if="rate !== null">{{ t('selectedRate') }}: 1 {{ currency }} = {{ Number(rate.toPrecision(5)) }} {{ trip.baseCurrency }}</p>
          <p v-else role="alert" class="text-danger">{{ t('noRateForExpense') }}</p>
          <p v-if="rateStatus" class="text-danger">{{ t(rateStatus) }}</p>
          <button v-if="mobile" type="button" :disabled="ratesLoading || readOnly" class="btn btn-text" @click="$emit('refresh')">{{ t(ratesLoading ? 'loadingRates' : 'refreshRates') }}</button>
        </div>

        <p class="mt-4 mb-2 text-sm text-mute">{{ t('payer') }}</p>
        <MemberPickRow :members="members" :model-value="paidBy" :disabled="readOnly" :label="t('payer')" @update:model-value="$emit('update:paidBy', $event)" />

        <p class="mt-4 mb-2 text-sm text-mute">{{ t('participants') }}</p>
        <MemberPickRow multiple :members="members" :model-value="sharedWith" :disabled="readOnly" :label="t('participants')" @toggle="$emit('toggle-participant', $event)" />

        <label class="mobile-item-row">
          <span class="shrink-0 text-mute">{{ t('itemField') }}</span>
          <input
            :aria-label="t('description')"
            :value="description"
            @input="$emit('update:description', $event.target.value)"
            type="text"
            :placeholder="t('description')"
            class="mobile-item-input"
          />
        </label>

        <div class="mobile-ticket-cut" aria-hidden="true"></div>
        <div class="flex items-baseline justify-between gap-3 py-3">
          <span class="text-mute">{{ t('perPerson') }}</span>
          <span class="mobile-money font-semibold">{{ averageLabel }}</span>
        </div>
        <button type="submit" :disabled="readOnly || rate === null" class="btn btn-primary w-full">
          {{ t('addExpenseButton') }}
        </button>
      </fieldset>
    </form>
    <details v-if="mobile" class="mt-5 text-mute text-sm">
      <summary class="min-h-11 cursor-pointer py-3">{{ t('referenceRates') }}</summary>
      <OfficialRates :read-only="readOnly" :trip="trip" :t="t" :loading="ratesLoading" :status="rateStatus" @refresh="$emit('refresh')" />
    </details>
  </div>
</template>

<script setup>
import AppSelect from './AppSelect.vue'
import MemberPickRow from './MemberPickRow.vue'
import { computed } from 'vue'
import OfficialRates from './OfficialRates.vue'
import { getOfficialRate } from '../lib/fx'
import { CURRENCIES } from '../config/currencies'
import { currencyOptions } from '../lib/selectOptions'
import { formatMoney, splitAmount } from '../lib/money'
import { validAmount } from '../lib/expense'
const props = defineProps({ mobile: Boolean, ratesLoading: Boolean, rateStatus: String, readOnly: Boolean, members: Array, amount: [Number, String], paidBy: String, description: String, sharedWith: Array, currency: String, trip: Object, t: Function })
const rate = computed(() => getOfficialRate(props.currency, props.trip))
const symbol = computed(() => formatMoney(0, props.currency).replace(/[0-9.,\s]/g, ''))
const amountSize = computed(() => {
  const length = String(props.amount ?? '').length
  if (length <= 7) return '2.5rem'
  if (length <= 9) return '2rem'
  if (length <= 12) return '1.5rem'
  return '1.125rem'
})
const averageLabel = computed(() => {
  if (!validAmount({ amount: props.amount, currency: props.currency }) || !props.sharedWith?.length) return props.t('noShare')
  const shares = splitAmount(Number(props.amount), props.sharedWith.length, props.currency)
  return formatMoney(shares[0], props.currency)
})
defineEmits(['update:amount', 'update:paidBy', 'update:description', 'update:currency', 'toggle-participant', 'submit', 'refresh'])
function guardCompose(event) {
  // 注音選字的 Enter 還在組字，不能當成新增花費（重新設計 3/4）。
  if (event.isComposing || event.keyCode === 229) event.preventDefault()
}
</script>
