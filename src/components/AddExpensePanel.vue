<template>
  <div class="p-4 min-w-0">
    <div class="flex items-center gap-2 mb-4">
      <h2 class="text-lg text-ink font-semibold">{{ t('addExpense') }}</h2>
    </div>

    <form @submit.prevent="$emit('submit')">
      <fieldset :disabled="readOnly" class="space-y-4 min-w-0">
        <div>
          <label class="block text-ink text-sm mb-2 text-left">{{ t('amount') }}</label>
          <input
            :value="amount"
            @input="$emit('update:amount', $event.target.value)"
            :aria-label="t('amount')" inputmode="decimal"
            type="number"
            :step="CURRENCIES[currency] === 0 ? 1 : 0.01" min="0"
            placeholder="0"
            class="field text-right text-xl font-semibold"
          />
        </div>

        <div class="space-y-2">
          <label class="block text-ink text-sm text-left">{{ t('currency') }}</label>
          <AppSelect :aria-label="t('currency')" :model-value="currency" @update:model-value="$emit('update:currency', $event)" :disabled="readOnly" :options="currencyOptions(t)" class="w-full" />
          <div v-if="currency !== trip.baseCurrency" class="text-sm text-mute space-y-1" aria-live="polite">
            <p v-if="rate !== null">{{ t('selectedRate') }}: 1 {{ currency }} = {{ Number(rate.toPrecision(5)) }} {{ trip.baseCurrency }}</p>
            <p v-else role="alert" class="text-danger">{{ t('noRateForExpense') }}</p>
            <p v-if="rateStatus" class="text-danger">{{ t(rateStatus) }}</p>
            <button v-if="mobile" type="button" :disabled="ratesLoading || readOnly" class="btn btn-text" @click="$emit('refresh')">{{ t(ratesLoading ? 'loadingRates' : 'refreshRates') }}</button>
          </div>
        </div>
        <div>
          <label class="block text-ink text-sm mb-2 text-left">{{ t('payer') }}</label>
          <AppSelect :aria-label="t('payer')" :model-value="paidBy" @update:model-value="$emit('update:paidBy', $event)" :disabled="readOnly" :placeholder="t('selectPayer')" :options="payerOptions(members)" class="w-full" />
        </div>

        <div>
          <label class="block text-ink text-sm mb-2 text-left">{{ t('description') }}</label>
          <input
            :aria-label="t('description')"
            :value="description"
            @input="$emit('update:description', $event.target.value)"
            type="text"
            :placeholder="t('description')"
            class="field"
          />
        </div>

        <div>
          <label class="block text-ink text-sm mb-2 text-left">{{ t('participants') }}</label>
          <div class="space-y-2">
            <label
              v-for="member in members"
              :key="member.id"
              class="flex items-center gap-3 p-3 rounded-lg bg-soft border border-line cursor-pointer"
            >
              <input
                type="checkbox"
                :value="member.id"
                :checked="sharedWith.includes(member.id)"
                @change="$emit('toggle-participant', member.id)"
                class="w-4 h-4"
              />
              <MemberCircle :name="member.name" :selected="sharedWith.includes(member.id)" />
              <span class="text-ink">{{ member.name }}</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          :disabled="readOnly || rate === null"
          class="btn btn-primary w-full"
        >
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
import MemberCircle from './MemberCircle.vue'
import { computed } from 'vue'
import OfficialRates from './OfficialRates.vue'
import { getOfficialRate } from '../lib/fx'
import { CURRENCIES } from '../config/currencies'
import { currencyOptions, payerOptions } from '../lib/selectOptions'
const props = defineProps({ mobile: Boolean, ratesLoading: Boolean, rateStatus: String, readOnly: Boolean, members: Array, amount: [Number, String], paidBy: String, description: String, sharedWith: Array, currency: String, trip: Object, t: Function })
const rate = computed(() => getOfficialRate(props.currency, props.trip))
defineEmits(['update:amount', 'update:paidBy', 'update:description', 'update:currency', 'toggle-participant', 'submit', 'refresh'])
</script>
