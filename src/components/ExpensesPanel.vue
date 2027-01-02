<template>
  <div class="p-4">
    <div class="flex items-center gap-2 mb-4">
      <h2 class="text-lg text-ink font-semibold">{{ t('expenseDetails') }}</h2>
    </div>

    <div v-if="expenses.length === 0" class="text-center py-8 bg-soft rounded-xl border border-line">
      <div class="text-mute">{{ t('noExpenses') }}</div>
    </div>

    <div v-else :class="grid ? 'grid grid-cols-3 gap-x-2 gap-y-3 items-stretch' : 'space-y-3'">
      <div
        v-for="(expense, index) in expenses"
        :key="expense.id"
        class="bg-soft border border-line rounded-xl p-4"
      >
        <div class="flex justify-between items-start mb-2">
          <div class="flex items-center gap-2">
            <span class="bg-card text-mute px-2 py-1 rounded text-xs">#{{ index + 1 }}</span>
            <span class="text-ink px-2 py-1 rounded text-sm font-semibold">
              {{ formatMoney(expense.amount, expense.currency) }}
            </span>
          </div>
          <div v-if="!readOnly" class="flex shrink-0">
            <button :aria-label="t('editExpense')" aria-haspopup="dialog" class="min-h-11 min-w-11 flex items-center justify-center text-mute hover:text-ink" @click="$emit('edit', expense.id)">
              <svg aria-hidden="true" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 4l4 4M4 20l4-1L20 7a2.8 2.8 0 00-4-4L4 15v5z" /></svg>
            </button>
            <button
              :aria-label="t('removeExpense')" @click="$emit('remove', expense.id)"
              class="min-h-11 min-w-11 flex items-center justify-center text-danger"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>

        <p v-if="expense.currency !== 'TWD'" class="text-xs text-mute mb-2">
          {{ approximateTwd(expense) }}
        </p>
        <div class="text-ink font-medium mb-2">
          {{ expense.description || t('untitled') }}
        </div>

        <div class="text-sm text-mute mb-3">
          {{ t('paidBy') }}:
          <span class="text-ink">{{ memberNames[expense.paidBy] || expense.paidBy }}</span>
        </div>

        <div>
          <div class="text-xs text-mute mb-1" :class="grid ? 'text-left' : ''">{{ t('participants') }}:</div>
          <div class="flex flex-wrap gap-1">
            <span
              v-for="participant in expense.sharedWith"
              :key="participant"
              class="inline-flex items-center gap-1 bg-card text-ink px-2 py-1 rounded text-xs"
            >
              <MemberCircle :name="memberNames[participant] || participant" />
              {{ memberNames[participant] || participant }}
            </span>
          </div>
        </div>

        <div class="mt-3 pt-3 border-t border-line">
          <div class="text-xs text-mute mb-1">{{ t('split') }}:</div>
          <div class="text-xs text-mute">
            <span v-for="(person, personIndex) in expense.sharedWith" :key="person">
              {{ memberNames[person] || person }} → {{ memberNames[expense.paidBy] || expense.paidBy }}: {{ formatMoney(splitAmount(expense.amount, expense.sharedWith.length, expense.currency)[personIndex], expense.currency) }}
              <br />
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import MemberCircle from './MemberCircle.vue'
import { formatMoney, splitAmount, toDisplay } from '../lib/money'
const props = defineProps({ readOnly: Boolean, expenses: Array, memberNames: Object, trip: Object, t: Function, grid: Boolean })
const approximateTwd = expense => {
  const amount = toDisplay(expense.amountInBase, 'TWD', props.trip)
  return amount === null ? props.t('approximateTwdUnavailable') :
    props.t('approximateAmount').replace('{amount}', formatMoney(amount, 'TWD'))
}
defineEmits(['remove', 'edit'])
</script>
