<template>
  <div class="min-w-0">
    <div v-if="expenses.length === 0" class="card px-5 py-10 text-center">
      <p class="text-mute">{{ t('noExpenses') }}</p>
    </div>
    <div v-else class="card">
      <div class="flex items-center justify-between gap-3 px-4 pt-4">
        <h2 class="text-sm text-mute">{{ t('whoPaysWhom') }}</h2>
        <AppSelect class="app-select-inline shrink-0" :aria-label="t('displayCurrency')" :model-value="effectiveDisplayCurrency" @update:model-value="$emit('update:displayCurrency', $event)" :options="currencyOptions(t, trip, { disableUnavailable: true })" />
      </div>
      <div v-if="Object.keys(finalSettlements).length === 0" class="px-4 py-6 text-sm text-ink">{{ t('allSettled') }}</div>
      <div v-else class="px-4">
        <div v-for="item in settlementRows" :key="item.key" class="flex items-start justify-between gap-3 border-b border-line py-3 last:border-b-0">
          <div class="min-w-0">
            <p class="break-words font-semibold text-ink">{{ item.title }}</p>
            <p class="break-words text-sm text-mute">{{ item.subtitle }}</p>
          </div>
          <p class="mobile-money shrink-0 text-lg font-semibold text-ink">{{ item.amount }}</p>
        </div>
      </div>
      <div class="mobile-ticket-cut" aria-hidden="true"></div>
      <div class="px-4 pb-4">
        <div class="flex items-baseline justify-between gap-3 py-3">
          <span class="text-mute">{{ t('totalExpenses') }}</span>
          <span class="mobile-money font-semibold text-ink">{{ totalLabel }}</span>
        </div>
        <h3 class="mb-2 text-sm text-mute">{{ t('eachOwes') }}</h3>
        <div v-for="(member, memberIndex) in members" :key="member.id" class="flex items-start justify-between gap-3 py-1.5">
          <span class="min-w-0 break-words text-ink">{{ member.name }}</span>
          <span class="mobile-money shrink-0 text-ink">{{ formatMoney(shouldPay[memberIndex], effectiveDisplayCurrency) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import AppSelect from './AppSelect.vue'
import { computed } from 'vue'
import { formatMoney, roundShares, toDisplay } from '../lib/money'
import { currencyOptions } from '../lib/selectOptions'
const props = defineProps({ members: Array, expenses: Array, totalExpenses: Number, perPersonAverage: Number,
  expenseBreakdown: Object, finalSettlements: Object, memberNames: Object, trip: Object, displayCurrency: String, t: Function, leftAlign: Boolean, myClaimId: String })
defineEmits(['update:displayCurrency'])
const effectiveDisplayCurrency = computed(() =>
  toDisplay(0, props.displayCurrency, props.trip) === null ? props.trip.baseCurrency : props.displayCurrency)
const totalLabel = computed(() => {
  const amount = money(props.totalExpenses)
  return effectiveDisplayCurrency.value === 'TWD' && props.expenses.some(expense => expense.currency !== 'TWD')
    ? props.t('convertedTotal').replace('{amount}', amount) : amount
})
const shouldPay = computed(() => roundShares(props.members.map(member =>
  toDisplay(props.expenseBreakdown[member.id] || 0, effectiveDisplayCurrency.value, props.trip)), effectiveDisplayCurrency.value))
const money = amount => formatMoney(toDisplay(amount, effectiveDisplayCurrency.value, props.trip), effectiveDisplayCurrency.value)
const settlementRows = computed(() => Object.entries(props.finalSettlements).flatMap(([debtor, settlements]) =>
  settlements.map(item => ({
    key: `${debtor}->${item.to}`,
    title: props.memberNames[debtor] || debtor,
    subtitle: item.to === props.myClaimId ? props.t('paysYou') : props.t('paysName').replace('{name}', props.memberNames[item.to] || item.to),
    amount: money(item.amount),
  }))))
</script>
