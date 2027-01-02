<template>
  <MenuDialog :title="t('editExpenseTitle')" :t="t" contained @close="$emit('close')">
    <form class="flex min-h-0 flex-col" @submit.prevent="save">
      <div class="min-h-0 overflow-y-auto space-y-4 pb-4">
        <label class="block text-sm text-ink">{{ t('description') }}
          <input :aria-label="t('description')" :value="draft.description" @input="draft.description = $event.target.value" class="field mt-2" />
        </label>
        <label class="block text-sm text-ink">{{ t('payer') }}
          <AppSelect :aria-label="t('payer')" v-model="draft.paidBy" :disabled="readOnly" :options="payerOptions(trip.members)" class="mt-2 w-full" :class="{ 'border-danger': !draft.paidBy }" :aria-invalid="!draft.paidBy" />
        </label>
        <label class="block text-sm text-ink">{{ t('currency') }}
          <AppSelect :aria-label="t('currency')" v-model="draft.currency" :disabled="readOnly" :options="currencyOptions(t)" class="mt-2 w-full" />
        </label>
        <p v-if="missingRate" role="alert" class="text-sm text-danger">{{ t('noRateForExpense') }}</p>
        <label class="block text-sm text-ink">{{ t('amount') }}
          <input :aria-label="t('amount')" :value="draft.amount" @input="draft.amount = $event.target.value" type="number" inputmode="decimal" min="0" :step="CURRENCIES[draft.currency] === 0 ? 1 : 0.01" class="field mt-2" :class="{ 'field-error': !validAmount(draft) }" :aria-invalid="!validAmount(draft)" />
        </label>
        <fieldset class="space-y-2" :class="{ 'rounded-lg border border-danger p-2': !draft.sharedWith.length }">
          <legend class="text-sm mb-2 text-ink">{{ t('participants') }}</legend>
          <label v-for="member in trip.members" :key="member.id" class="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3 py-2 text-ink">
            <input type="checkbox" :value="member.id" :checked="draft.sharedWith.includes(member.id)" @change="toggle(member.id)" />
            <MemberCircle :name="member.name" :selected="draft.sharedWith.includes(member.id)" />
            {{ member.name }}
          </label>
        </fieldset>
        <p v-if="!validExpense(draft, trip)" role="alert" class="text-sm text-danger">{{ t('invalidExpense') }}</p>
      </div>
      <div class="shrink-0 flex gap-2 border-t border-line bg-card pt-3">
        <button type="button" class="btn btn-secondary min-h-11 flex-1" @click="$emit('close')">{{ t('cancel') }}</button>
        <button type="submit" :disabled="readOnly || !candidate" class="btn btn-primary min-h-11 flex-1">{{ t('saveChanges') }}</button>
      </div>
    </form>
  </MenuDialog>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import MemberCircle from './MemberCircle.vue'
import { computed, ref } from 'vue'
import MenuDialog from './MenuDialog.vue'
import { CURRENCIES } from '../config/currencies'
import { getOfficialRate } from '../lib/fx'
import { editedExpense, validAmount, validExpense } from '../lib/expense'
import { currencyOptions, payerOptions } from '../lib/selectOptions'
const props = defineProps({ expense: Object, trip: Object, readOnly: Boolean, t: Function })
const emit = defineEmits(['close', 'save'])
const draft = ref({ description: props.expense.description || '', paidBy: props.expense.paidBy,
  sharedWith: [...props.expense.sharedWith], currency: props.expense.currency, amount: props.expense.amount })
const missingRate = computed(() => draft.value.currency !== props.expense.currency && getOfficialRate(draft.value.currency, props.trip) === null)
const candidate = computed(() => editedExpense(props.expense, draft.value, props.trip))
function toggle(id) {
  draft.value.sharedWith = draft.value.sharedWith.includes(id)
    ? draft.value.sharedWith.filter(member => member !== id) : [...draft.value.sharedWith, id]
}
function save() {
  if (!props.readOnly && candidate.value) emit('save', props.expense.id, { ...draft.value, sharedWith: [...draft.value.sharedWith] })
}
</script>
