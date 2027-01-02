<template>
  <div class="p-4">
    <div class="flex items-center gap-2 mb-4">
      <h2 class="text-lg text-ink font-semibold">{{ t('settlementSummary') }}</h2>
    </div>

    <div class="mb-3">
      <label class="text-sm text-mute mr-2">{{ t('displayCurrency') }}</label>
      <AppSelect :aria-label="t('displayCurrency')" :model-value="effectiveDisplayCurrency" @update:model-value="$emit('update:displayCurrency', $event)" :options="currencyOptions(t, trip, { disableUnavailable: true })" />
    </div>
    <div v-if="expenses.length === 0" class="text-center py-8 bg-soft rounded-xl border border-line">
      <div class="text-mute">{{ t('noExpenses') }}</div>
    </div>

    <div v-else class="space-y-4">
      <Ticket :title="t('totalExpenses')" :amount="totalLabel" />

      <div>
        <h4 class="text-ink font-medium mb-3" :class="leftAlign ? 'text-left' : ''">{{ t('shouldPay') }}</h4>
        <div class="space-y-2">
          <div
            v-for="(member, memberIndex) in members"
            :key="member.id"
            class="flex justify-between items-center p-3 rounded-lg bg-soft border border-line"
          >
            <span class="text-sm text-ink">{{ member.name }}</span>
            <span class="text-ink font-medium text-sm">{{ formatMoney(shouldPay[memberIndex], effectiveDisplayCurrency) }}</span>
          </div>
        </div>
      </div>

      <div class="border-t border-line pt-4">
        <h4 class="text-ink font-medium mb-3">{{ t('finalSettlement') }}</h4>
        <div v-if="Object.keys(finalSettlements).length === 0" class="text-center py-4 bg-soft rounded-lg border border-line">
          <div class="text-ink font-medium text-sm">{{ t('allSettled') }}</div>
        </div>

        <Ticket
          v-for="item in settlementTickets"
          :key="item.key"
          class="mb-2"
          :title="item.title"
          :subtitle="item.subtitle"
          :amount="item.amount"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import AppSelect from './AppSelect.vue'
import MemberCircle from './MemberCircle.vue'
import Ticket from './Ticket.vue'
import { computed } from 'vue'
import { formatMoney, roundShares, toDisplay } from '../lib/money'
import { currencyOptions } from '../lib/selectOptions'
const props = defineProps({ members: Array, expenses: Array, totalExpenses: Number, perPersonAverage: Number,
  expenseBreakdown: Object, finalSettlements: Object, memberNames: Object, trip: Object, displayCurrency: String, t: Function, leftAlign: Boolean })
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
const settlementTickets = computed(() => Object.entries(props.finalSettlements).flatMap(([debtor, settlements]) =>
  settlements.map(item => ({
    key: `${debtor}->${item.to}`,
    title: props.memberNames[debtor] || debtor,
    subtitle: `${props.t('owes')} ${props.memberNames[item.to] || item.to}`,
    amount: money(item.amount),
  }))))
</script>
