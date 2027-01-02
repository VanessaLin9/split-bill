<template>
  <div class="min-w-0 space-y-3">
    <div v-if="expenses.length === 0" class="card px-5 py-10 text-center">
      <p class="text-lg font-semibold text-ink">{{ t('noExpenses') }}</p>
      <p class="mt-2 text-sm text-mute">{{ t('emptyExpensesHint') }}</p>
      <button v-if="!readOnly" type="button" class="btn btn-primary mt-5" @click="$emit('add')">{{ t('addExpense') }}</button>
    </div>

    <article v-for="expense in expenses" :key="expense.id" class="card">
      <button type="button" class="expense-summary" :aria-expanded="openId === expense.id ? 'true' : 'false'" @click="toggle(expense.id)">
        <span class="min-w-0 flex-1 text-left">
          <span class="block break-words font-semibold text-ink">{{ expense.description || t('untitled') }}</span>
          <span class="mt-1 block break-words text-sm text-mute">{{ paidLine(expense) }}</span>
        </span>
        <span class="shrink-0 text-right">
          <span class="mobile-money block font-semibold text-ink">{{ formatMoney(expense.amount, expense.currency) }}</span>
          <span v-if="expense.currency !== 'TWD'" class="mt-1 block text-xs text-mute">{{ approximateTwd(expense) }}</span>
        </span>
      </button>
      <div v-if="openId === expense.id" class="pb-4">
        <div class="mobile-ticket-cut mb-3" aria-hidden="true"></div>
        <div class="px-4">
        <div v-for="(person, personIndex) in expense.sharedWith" :key="person" class="flex items-baseline justify-between gap-3 py-1.5">
          <span class="min-w-0 break-words text-ink">{{ memberNames[person] || person }}</span>
          <span class="mobile-money shrink-0 text-ink">{{ formatMoney(splitAmount(expense.amount, expense.sharedWith.length, expense.currency)[personIndex], expense.currency) }}</span>
        </div>
        <div v-if="!readOnly" class="mt-3 flex items-center justify-between gap-3">
          <button type="button" class="btn btn-text text-danger" :aria-label="t('removeExpense')" @click="$emit('remove', expense.id)">{{ t('deleteShort') }}</button>
          <button type="button" class="btn btn-secondary min-h-11 min-w-11" :aria-label="t('editExpense')" aria-haspopup="dialog" @click="$emit('edit', expense.id)">{{ t('editShort') }}</button>
        </div>
        </div>
      </div>
    </article>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { formatMoney, splitAmount, toDisplay } from '../lib/money'
const props = defineProps({ readOnly: Boolean, expenses: Array, memberNames: Object, trip: Object, t: Function, grid: Boolean })
const openId = ref('')
const toggle = id => { openId.value = openId.value === id ? '' : id }
const paidLine = expense => props.t('paidSplitCount')
  .replace('{name}', props.memberNames[expense.paidBy] || expense.paidBy)
  .replace('{count}', String(expense.sharedWith.length))
const approximateTwd = expense => {
  const amount = toDisplay(expense.amountInBase, 'TWD', props.trip)
  return amount === null ? props.t('approximateTwdUnavailable') :
    props.t('approximateAmount').replace('{amount}', formatMoney(amount, 'TWD'))
}
defineEmits(['remove', 'edit', 'add'])
</script>
