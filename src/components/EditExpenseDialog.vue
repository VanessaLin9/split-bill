<template>
  <MenuDialog :title="t('editExpenseTitle')" :t="t" contained @close="$emit('close')">
    <form class="flex min-h-0 flex-col" @submit.prevent="save">
      <div class="min-h-0 overflow-y-auto space-y-4 pb-4">
        <label class="block text-sm">{{ t('description') }}
          <input :aria-label="t('description')" :value="draft.description" @input="draft.description = $event.target.value" class="edit-field" />
        </label>
        <label class="block text-sm">{{ t('payer') }}
          <select :aria-label="t('payer')" :value="draft.paidBy" @change="draft.paidBy = $event.target.value" class="edit-field">
            <option v-for="member in trip.members" :key="member.id" :value="member.id">{{ member.name }}</option>
          </select>
        </label>
        <label class="block text-sm">{{ t('currency') }}
          <select :aria-label="t('currency')" :value="draft.currency" @change="draft.currency = $event.target.value" class="edit-field">
            <option v-for="code in SUPPORTED_CURRENCIES" :key="code">{{ code }}</option>
          </select>
        </label>
        <p v-if="missingRate" role="alert" class="text-sm text-amber-200">{{ t('noRateForExpense') }}</p>
        <label class="block text-sm">{{ t('amount') }}
          <input :aria-label="t('amount')" :value="draft.amount" @input="draft.amount = $event.target.value" type="number" inputmode="decimal" min="0" :step="CURRENCIES[draft.currency] === 0 ? 1 : 0.01" class="edit-field" />
        </label>
        <fieldset class="space-y-2">
          <legend class="text-sm mb-2">{{ t('participants') }}</legend>
          <label v-for="member in trip.members" :key="member.id" class="flex min-h-11 items-center gap-3 rounded-lg border border-white/20 px-3 py-2">
            <input type="checkbox" :value="member.id" :checked="draft.sharedWith.includes(member.id)" @change="toggle(member.id)" />
            {{ member.name }}
          </label>
        </fieldset>
        <p v-if="!validExpense(draft, trip)" role="alert" class="text-sm text-amber-200">{{ t('invalidExpense') }}</p>
      </div>
      <div class="shrink-0 flex gap-2 border-t border-white/20 bg-slate-900 pt-3">
        <button type="button" class="min-h-11 flex-1 rounded-lg border border-white/20 px-3" @click="$emit('close')">{{ t('cancel') }}</button>
        <button type="submit" :disabled="readOnly || !candidate" class="min-h-11 flex-1 rounded-lg bg-purple-600 px-3 disabled:opacity-50">{{ t('saveChanges') }}</button>
      </div>
    </form>
  </MenuDialog>
</template>
<script setup>
import { computed, ref } from 'vue'
import MenuDialog from './MenuDialog.vue'
import { CURRENCIES, SUPPORTED_CURRENCIES } from '../config/currencies'
import { getOfficialRate } from '../lib/fx'
import { editedExpense, validExpense } from '../lib/expense'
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
<style scoped>
.edit-field { display: block; width: 100%; min-height: 44px; margin-top: .5rem; border: 1px solid #ffffff33; border-radius: .5rem; background: #1e293b; padding: .5rem .75rem; }
</style>
