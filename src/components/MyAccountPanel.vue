<template>
  <section class="min-w-0">
    <div v-if="!me" class="space-y-3" :class="mobile ? 'card p-5 text-sm text-mute' : 'text-sm text-mute'">
      <p>{{ t(canClaimMember ? 'mineClaimPrompt' : 'mineClaimUnavailable') }}</p>
      <button v-if="canClaimMember" type="button" :class="mobile ? 'btn btn-primary' : 'btn btn-primary'" @click="$emit('members')">{{ t('goToMembersToClaim') }}</button>
    </div>
    <div v-else class="mine-board" :class="mobile ? 'is-mobile' : 'is-desktop'">
      <div class="mine-summary" :class="mobile ? 'card px-4 py-3' : ''">
        <div class="mine-net">
          <div class="mb-2 flex items-center justify-between gap-3">
            <p class="text-sm text-mute">{{ netLabel }}</p>
            <AppSelect class="app-select-inline shrink-0" :aria-label="t('displayCurrency')" :model-value="account.display.currency" @update:model-value="$emit('update:displayCurrency', $event)" :options="currencyOptions(t, trip, { disableUnavailable: true })" />
          </div>
          <p data-testid="mine-net" class="mobile-amount-display break-words font-semibold" :class="account.display.net < 0 ? 'text-danger' : 'text-ink'">
            <span class="mobile-amount-symbol">{{ symbol }}</span>{{ netFigure }}
          </p>
        </div>
        <div class="mine-people">
          <div class="mobile-ticket-cut" aria-hidden="true"></div>
          <p v-if="!mobile" class="mb-1 text-sm text-mute">{{ t('mineSettlements') }}</p>
          <p v-if="!account.display.settlements.length" class="py-2 text-sm text-mute">{{ t('mineNoSettlements') }}</p>
          <div v-for="item in account.display.settlements" :key="`${item.from}->${item.to}`" class="mine-people-row flex items-baseline justify-between gap-3 py-2">
            <span class="min-w-0 break-words text-ink">{{ settlementLabel(item) }}</span>
            <span class="mobile-money shrink-0 font-semibold text-ink">{{ money(item.amount) }}</span>
          </div>
        </div>
        <div class="mine-totals">
          <div v-if="mobile" class="mobile-ticket-cut" aria-hidden="true"></div>
          <div class="flex items-baseline justify-between gap-3 py-1.5">
            <span class="text-mute">{{ t(mobile ? 'minePaidFirst' : 'minePaid') }}</span>
            <span class="mobile-money font-semibold text-ink">{{ money(account.display.paid) }}</span>
          </div>
          <div class="flex items-baseline justify-between gap-3 py-1.5">
            <span class="text-mute">{{ t(mobile ? 'mineShareDue' : 'mineShare') }}</span>
            <span class="mobile-money font-semibold text-ink">{{ money(account.display.share) }}</span>
          </div>
        </div>
      </div>
      <div class="mine-details" :class="mobile ? 'card p-4' : ''">
        <h3 class="mb-3 font-semibold text-ink">{{ t(mobile ? 'mineRelated' : 'mineExpenses') }}</h3>
        <p v-if="!account.rows.length" class="py-4 text-center text-sm text-mute">{{ t('mineNoExpenses') }}</p>
        <article v-for="expense in account.rows" :key="expense.id" :class="mobile ? 'flex items-start justify-between gap-3 border-t border-line py-3 first:border-t-0' : 'mine-expense-row'">
          <div class="min-w-0">
            <p class="break-words font-semibold text-ink">{{ expense.description || t('untitled') }}</p>
            <p v-if="mobile" class="mt-1 break-words text-sm text-mute">{{ relatedLine(expense) }}</p>
            <p v-else class="mt-1 break-words text-sm text-mute">{{ expense.paidByMe ? t('minePaidThis') : (memberNames[expense.paidBy] || expense.paidBy) }}</p>
            <p v-if="expense.currency !== 'TWD'" class="text-xs text-mute">{{ approximateTwd(expense) }}</p>
          </div>
          <div class="shrink-0 text-right">
            <p class="mobile-money font-semibold text-ink">{{ formatMoney(expense.amount, expense.currency) }}</p>
            <p v-if="!mobile" class="mt-1 text-sm text-mute">{{ t('mineShare') }} {{ formatMoney(expense.myShare, expense.currency) }}</p>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { computed } from 'vue'
import { formatMoney, toDisplay } from '../lib/money'
import { currencyOptions } from '../lib/selectOptions'
import { getMyAccountDisplay } from '../lib/myAccount'
const props = defineProps({ members: Array, expenses: Array, myClaimId: String, memberNames: Object,
  trip: Object, displayCurrency: String, canClaimMember: Boolean, t: Function, mobile: Boolean })
defineEmits(['members', 'update:displayCurrency'])
const me = computed(() => props.members.find(member => member.id === props.myClaimId))
const account = computed(() => getMyAccountDisplay(props.expenses, props.members, props.myClaimId, props.trip, props.displayCurrency))
const money = amount => formatMoney(amount, account.value.display.currency)
const symbol = computed(() => formatMoney(0, account.value.display.currency).replace(/[0-9.,\s]/g, ''))
const netFigure = computed(() => formatMoney(Math.abs(account.value.display.net), account.value.display.currency).replace(/^[^\d-]+/, ''))
const netLabel = computed(() => {
  if (props.mobile) return props.t(account.value.display.net < 0 ? 'minePayTotal' : account.value.display.net === 0 ? 'mineSettled' : 'mineReceiveTotal')
  if (account.value.display.net === 0) return props.t('mineSettled')
  return props.t(account.value.display.net > 0 ? 'mineReceivable' : 'minePayable').replace('{amount}', '').trim()
})
const settlementLabel = item => {
  const outgoing = item.from === me.value.id, other = outgoing ? item.to : item.from
  const name = props.memberNames[other] || other
  return props.t(outgoing ? 'youPayAmount' : 'paysYouAmount').replace('{name}', name)
}
const relatedLine = expense => expense.paidByMe
  ? props.t('minePaidShare').replace('{amount}', formatMoney(expense.myShare, expense.currency))
  : props.t('mineOtherShare').replace('{name}', props.memberNames[expense.paidBy] || expense.paidBy).replace('{amount}', formatMoney(expense.myShare, expense.currency))
const approximateTwd = expense => {
  const amount = toDisplay(expense.amountInBase ?? expense.amount, 'TWD', props.trip)
  return amount === null ? props.t('approximateTwdUnavailable') :
    props.t('approximateAmount').replace('{amount}', formatMoney(amount, 'TWD'))
}
</script>
