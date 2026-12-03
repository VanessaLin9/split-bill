<template>
  <section class="p-4 min-w-0">
    <h2 class="text-lg text-white font-semibold mb-4">{{ t('tabMine') }}<span v-if="me" class="text-sm text-white/60"> · {{ me.name }}</span></h2>
    <div v-if="!me" class="text-sm text-white/70 space-y-3">
      <p>{{ t(canClaimMember ? 'mineClaimPrompt' : 'mineClaimUnavailable') }}</p>
      <button v-if="canClaimMember" type="button" class="min-h-11 rounded px-3 py-2 text-blue-200 underline hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300" @click="$emit('members')">{{ t('goToMembersToClaim') }}</button>
    </div>
    <template v-else>
      <label class="block text-sm text-white/80 mb-4">
        {{ t('displayCurrency') }}
        <AppSelect :aria-label="t('displayCurrency')" :model-value="account.display.currency" @update:model-value="$emit('update:displayCurrency', $event)" :options="SUPPORTED_CURRENCIES.map(code => ({ value: code, label: code, disabled: toDisplay(0, code, trip) === null }))" class="ml-2" />
      </label>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-6">
        <div class="bg-white/5 border border-white/10 rounded-xl p-3">
          <p class="text-sm text-white/60">{{ t('minePaid') }}</p>
          <p class="text-xl text-white font-semibold break-words">{{ money(account.display.paid) }}</p>
        </div>
        <div class="bg-white/5 border border-white/10 rounded-xl p-3">
          <p class="text-sm text-white/60">{{ t('mineShare') }}</p>
          <p class="text-xl text-white font-semibold break-words">{{ money(account.display.share) }}</p>
        </div>
        <div class="bg-white/5 border border-white/10 rounded-xl p-3">
          <p class="text-sm text-white/60">{{ t('mineNet') }}</p>
          <p data-testid="mine-net" class="text-xl font-semibold break-words" :class="account.display.net < 0 ? 'text-red-300' : 'text-green-300'">
            {{ account.display.net === 0 ? t('mineSettled') : t(account.display.net > 0 ? 'mineReceivable' : 'minePayable').replace('{amount}', money(Math.abs(account.display.net))) }}
          </p>
        </div>
      </div>
      <h3 class="text-white font-medium mb-3">{{ t('mineExpenses') }}</h3>
      <p v-if="!account.rows.length" class="text-center py-6 text-white/60 bg-white/5 rounded-xl mb-4">{{ t('mineNoExpenses') }}</p>
      <div v-else class="space-y-3 mb-6">
        <article v-for="expense in account.rows" :key="expense.id" class="bg-white/5 border border-white/10 rounded-xl p-3 space-y-2">
          <div class="flex flex-wrap justify-between gap-2 text-white">
            <span class="break-words min-w-0">{{ expense.description || t('untitled') }}</span>
            <span class="font-semibold">{{ formatMoney(expense.amount, expense.currency) }}</span>
          </div>
          <p v-if="expense.currency !== 'TWD'" class="text-xs text-white/50">{{ approximateTwd(expense) }}</p>
          <p class="text-sm text-white/70">{{ t('paidBy') }}: {{ memberNames[expense.paidBy] || expense.paidBy }}</p>
          <p v-if="expense.paidByMe" class="text-sm text-blue-200">{{ t('minePaidThis') }}</p>
          <p class="text-sm text-white/70">{{ t('mineShare') }}: {{ formatMoney(expense.myShare, expense.currency) }}</p>
        </article>
      </div>
      <h3 class="text-white font-medium mb-3">{{ t('mineSettlements') }}</h3>
      <p v-if="!account.display.settlements.length" class="text-sm text-white/60 py-4">{{ t('mineNoSettlements') }}</p>
      <ul v-else class="space-y-2">
        <li v-for="item in account.display.settlements" :key="`${item.from}->${item.to}`" class="text-sm text-white bg-white/5 border border-white/10 rounded-lg p-3">
          {{ settlementText(item) }}
        </li>
      </ul>
    </template>
  </section>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { computed } from 'vue'
import { SUPPORTED_CURRENCIES } from '../config/currencies'
import { formatMoney, toDisplay } from '../lib/money'
import { getMyAccountDisplay } from '../lib/myAccount'
const props = defineProps({ members: Array, expenses: Array, myClaimId: String, memberNames: Object,
  trip: Object, displayCurrency: String, canClaimMember: Boolean, t: Function })
defineEmits(['members', 'update:displayCurrency'])
const me = computed(() => props.members.find(member => member.id === props.myClaimId))
const account = computed(() => getMyAccountDisplay(props.expenses, props.members, props.myClaimId, props.trip, props.displayCurrency))
const money = amount => formatMoney(amount, account.value.display.currency)
const settlementText = item => {
  const outgoing = item.from === me.value.id, other = outgoing ? item.to : item.from
  return props.t(outgoing ? 'minePayTo' : 'mineReceiveFrom')
    .replace('{name}', props.memberNames[other] || other).replace('{amount}', money(item.amount))
}
const approximateTwd = expense => {
  const amount = toDisplay(expense.amountInBase ?? expense.amount, 'TWD', props.trip)
  return amount === null ? props.t('approximateTwdUnavailable') :
    props.t('approximateAmount').replace('{amount}', formatMoney(amount, 'TWD'))
}
</script>
