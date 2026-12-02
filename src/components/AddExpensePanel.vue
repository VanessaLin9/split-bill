<template>
  <div class="p-4 min-w-0">
    <div class="flex items-center gap-2 mb-4">
      <div class="p-1.5 bg-gradient-to-br from-purple-500 to-pink-600 rounded-lg">
        <svg class="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      </div>
      <h2 class="text-lg text-white font-semibold ">{{ t('addExpense') }}</h2>
    </div>

    <form @submit.prevent="$emit('submit')">
      <fieldset :disabled="readOnly" class="space-y-4 min-w-0">
        <div>
          <label class="block text-white/90 text-sm mb-2 text-left">{{ t('amount') }}</label>
          <input
            :value="amount"
            @input="$emit('update:amount', $event.target.value)"
            :aria-label="t('amount')" inputmode="decimal"
            type="number"
            :step="CURRENCIES[currency] === 0 ? 1 : 0.01" min="0"
            placeholder="0"
            class="w-full bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white placeholder-white/50 text-right text-xl font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500/50"
          />
        </div>

        <div class="space-y-2">
          <label class="block text-white/90 text-sm text-left">{{ t('currency') }}</label>
          <select :aria-label="t('currency')" :value="currency" @change="$emit('update:currency', $event.target.value)" class="w-full bg-slate-800 border border-white/20 rounded-lg px-3 py-2 text-white">
            <option v-for="code in SUPPORTED_CURRENCIES" :key="code">{{ code }}</option>
          </select>
          <div v-if="currency !== trip.baseCurrency" class="text-sm text-blue-100 space-y-1" aria-live="polite">
            <p v-if="rate !== null">{{ t('selectedRate') }}: 1 {{ currency }} = {{ Number(rate.toPrecision(5)) }} {{ trip.baseCurrency }}</p>
            <p v-else role="alert" class="text-amber-200">{{ t('noRateForExpense') }}</p>
            <p v-if="rateStatus" class="text-amber-200">{{ t(rateStatus) }}</p>
            <button v-if="mobile" type="button" :disabled="ratesLoading || readOnly" class="min-h-11 underline" @click="$emit('refresh')">{{ t(ratesLoading ? 'loadingRates' : 'refreshRates') }}</button>
          </div>
        </div>
        <div>
          <label class="block text-white/90 text-sm mb-2 text-left">{{ t('payer') }}</label>
          <select
            :aria-label="t('payer')"
            :value="paidBy"
            @change="$emit('update:paidBy', $event.target.value)"
            class="w-full bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500/50"
          >
            <option disabled value="">{{ t('selectPayer') }}</option>
            <option v-for="member in members" :key="member.id" :value="member.id" class="text-gray-900">{{ member.name }}</option>
          </select>
        </div>

        <div>
          <label class="block text-white/90 text-sm mb-2 text-left">{{ t('description') }}</label>
          <input
            :aria-label="t('description')"
            :value="description"
            @input="$emit('update:description', $event.target.value)"
            type="text"
            :placeholder="t('description')"
            class="w-full bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
          />
        </div>

        <div>
          <label class="block text-white/90 text-sm mb-2 text-left">{{ t('participants') }}</label>
          <div class="space-y-2">
            <label
              v-for="member in members"
              :key="member.id"
              class="flex items-center gap-3 p-3 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-all cursor-pointer"
            >
              <input
                type="checkbox"
                :value="member.id"
                :checked="sharedWith.includes(member.id)"
                @change="$emit('toggle-participant', member.id)"
                class="w-4 h-4 text-purple-600 rounded focus:ring-purple-500 focus:ring-2"
              />
              <span class="text-white">{{ member.name }}</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          :disabled="readOnly || rate === null"
          class="w-full bg-gradient-to-r from-purple-500 to-pink-600 text-white py-3 rounded-lg font-semibold hover:from-purple-600 hover:to-pink-700 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
          {{ t('addExpenseButton') }}
        </button>
      </fieldset>
    </form>
    <details v-if="mobile" class="mt-5 text-blue-100 text-sm">
      <summary class="min-h-11 cursor-pointer py-3">{{ t('referenceRates') }}</summary>
      <OfficialRates :read-only="readOnly" :trip="trip" :t="t" :loading="ratesLoading" :status="rateStatus" @refresh="$emit('refresh')" />
    </details>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import OfficialRates from './OfficialRates.vue'
import { getOfficialRate } from '../lib/fx'
import { CURRENCIES, SUPPORTED_CURRENCIES } from '../config/currencies'
const props = defineProps({ mobile: Boolean, ratesLoading: Boolean, rateStatus: String, readOnly: Boolean, members: Array, amount: [Number, String], paidBy: String, description: String, sharedWith: Array, currency: String, trip: Object, t: Function })
const rate = computed(() => getOfficialRate(props.currency, props.trip))
defineEmits(['update:amount', 'update:paidBy', 'update:description', 'update:currency', 'toggle-participant', 'submit', 'refresh'])
</script>
