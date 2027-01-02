<template>
  <MenuDialog :title="t('editExpenseTitle')" :t="t" contained @close="$emit('close')">
    <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="save" @keydown.enter="guardCompose">
      <div class="min-h-0 overflow-y-auto pb-4">
        <div class="mobile-amount-head">
          <span class="text-sm text-mute">{{ t('amount') }}</span>
          <AppSelect class="app-select-inline shrink-0" :aria-label="t('currency')" v-model="draft.currency" :disabled="readOnly" :options="currencyOptions(t)" />
        </div>
        <div class="mobile-amount-row">
          <span class="mobile-amount-symbol" aria-hidden="true">{{ symbol }}</span>
          <input :aria-label="t('amount')" :value="draft.amount" @input="draft.amount = $event.target.value" type="number" inputmode="decimal" min="0" :step="CURRENCIES[draft.currency] === 0 ? 1 : 0.01" class="mobile-amount-input" :style="{ '--mobile-amount-size': amountSize }" :class="{ 'field-error': !validAmount(draft) }" :aria-invalid="!validAmount(draft)" />
        </div>
        <p v-if="missingRate" role="alert" class="mt-2 text-sm text-danger">{{ t('noRateForExpense') }}</p>
        <p class="mt-4 mb-2 text-sm text-mute">{{ t('payer') }}</p>
        <MemberPickRow :members="trip.members" v-model="draft.paidBy" :disabled="readOnly" :label="t('payer')" />
        <p class="mt-4 mb-2 text-sm text-mute">{{ t('participants') }}</p>
        <fieldset :class="draft.sharedWith.length ? '' : 'rounded-lg border border-danger p-2'">
          <legend class="sr-only">{{ t('participants') }}</legend>
          <MemberPickRow multiple :members="trip.members" :model-value="draft.sharedWith" :disabled="readOnly" :label="t('participants')" @toggle="toggle" />
        </fieldset>
        <label class="mobile-item-row">
          <span class="shrink-0 text-mute">{{ t('itemField') }}</span>
          <input :aria-label="t('description')" :value="draft.description" @input="draft.description = $event.target.value" class="mobile-item-input" />
        </label>
        <div class="mobile-ticket-cut" aria-hidden="true"></div>
        <div class="flex items-baseline justify-between gap-3 py-3">
          <span class="text-mute">{{ t('perPerson') }}</span>
          <span class="mobile-money font-semibold">{{ averageLabel }}</span>
        </div>
        <p v-if="!validExpense(draft, trip)" role="alert" class="text-sm text-danger">{{ t('invalidExpense') }}</p>
      </div>
      <div class="shrink-0 bg-card pt-3">
        <button type="submit" :disabled="readOnly || !candidate" class="btn btn-primary min-h-11 w-full">{{ t('saveChanges') }}</button>
      </div>
    </form>
  </MenuDialog>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import MemberPickRow from './MemberPickRow.vue'
import { computed, ref } from 'vue'
import MenuDialog from './MenuDialog.vue'
import { CURRENCIES } from '../config/currencies'
import { getOfficialRate } from '../lib/fx'
import { editedExpense, validAmount, validExpense } from '../lib/expense'
import { currencyOptions } from '../lib/selectOptions'
import { formatMoney, splitAmount } from '../lib/money'
const props = defineProps({ expense: Object, trip: Object, readOnly: Boolean, t: Function })
const emit = defineEmits(['close', 'save'])
const draft = ref({ description: props.expense.description || '', paidBy: props.expense.paidBy,
  sharedWith: [...props.expense.sharedWith], currency: props.expense.currency, amount: props.expense.amount })
const missingRate = computed(() => draft.value.currency !== props.expense.currency && getOfficialRate(draft.value.currency, props.trip) === null)
const candidate = computed(() => editedExpense(props.expense, draft.value, props.trip))
const symbol = computed(() => formatMoney(0, draft.value.currency).replace(/[0-9.,\s]/g, ''))
const amountSize = computed(() => {
  const length = String(draft.value.amount ?? '').length
  if (length <= 7) return '2.5rem'
  if (length <= 9) return '2rem'
  if (length <= 12) return '1.5rem'
  return '1.125rem'
})
const averageLabel = computed(() => {
  if (!validAmount(draft.value) || !draft.value.sharedWith.length) return props.t('noShare')
  const shares = splitAmount(Number(draft.value.amount), draft.value.sharedWith.length, draft.value.currency)
  return formatMoney(shares[0], draft.value.currency)
})
function toggle(id) {
  draft.value.sharedWith = draft.value.sharedWith.includes(id)
    ? draft.value.sharedWith.filter(member => member !== id) : [...draft.value.sharedWith, id]
}
function save() {
  if (!props.readOnly && candidate.value) emit('save', props.expense.id, { ...draft.value, sharedWith: [...draft.value.sharedWith] })
}
function guardCompose(event) {
  // 注音選字的 Enter 還在組字，不能當成儲存變更（重新設計 3/4）。
  if (event.isComposing || event.keyCode === 229) event.preventDefault()
}
</script>
