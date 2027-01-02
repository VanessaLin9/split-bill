<template>
  <header class="relative z-10 border-b border-line bg-card">
    <div class="w-full px-4 sm:px-6 lg:px-8">
      <div class="flex justify-between items-center h-20">
        <div class="flex items-center gap-4">
          <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-selected text-selected-ink">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
            </svg>
          </div>
          <div>
            <h1 class="text-2xl font-bold text-ink">{{ t('title') }}</h1>
            <p class="text-sm text-mute">{{ t('tagline') }}</p>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <button v-if="isAdmin" class="btn btn-secondary" @click="$emit('admin')">{{ t('cloudUsers') }} <span class="rounded bg-primary px-2">{{ pendingCount }}</span></button>
          <button class="btn btn-secondary" @click="$emit('language')">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
            </svg>
            <span class="font-medium">{{ language === 'zh' ? 'English' : '中文' }}</span>
          </button>
          <button v-if="canClearData" :disabled="syncBusy" class="btn btn-danger" @click="$emit('clear')">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span class="font-medium">{{ t('clearAllData') }}</span>
          </button>
        </div>
      </div>
    </div>
    <div v-if="authConfigured" class="relative px-4 pb-2">
      <button v-if="accessBlocked" class="btn btn-text" @click="$emit('open-cloud')">{{ t('accessTitle') }}</button>
      <AuthButton :configured="authConfigured" :user="user" :busy="authBusy" :error="authError" :t="t" @sign-in="$emit('show-login')" @sign-out="$emit('sign-out')" />
    </div>
  </header>
  <TripSwitcher :quota-message="quotaMessage" v-if="cloudUser" :read-only="readOnly" :trips="cloudTrips" :role="role" :active-id="activeId" :name="trip.name" :status="syncStatus" :busy="syncBusy || !!syncDialog" :error="syncError" :t="t" @select="$emit('select', $event)" @new="$emit('new')" @rename="$emit('rename', $event)" @retry="$emit('retry')" @share="$emit('share')" @people="$emit('people')" @delete="$emit('delete')" @upload="$emit('upload')" />
  <OfficialRates :read-only="readOnly" :trip="trip" :t="t" :loading="ratesLoading" :status="rateStatus" @refresh="$emit('refresh')" />
  <div class="p-6">
    <p v-if="banner" role="alert" class="relative px-4 py-2 text-danger">{{ t(banner) }} <button class="btn btn-text" @click="$emit('clear-banner')">{{ t('close') }}</button></p>
    <p v-if="readOnly" class="relative px-4 py-2 text-mute text-xs">{{ t('readOnly') }}</p>
    <div class="bg-card border-b border-line px-4 py-3 lg:px-6 lg:py-4">
      <div class="flex justify-between items-center">
        <div class="text-ink">
          <div class="text-sm text-mute">{{ t('totalExpenses') }}</div>
          <div class="text-xl font-bold">{{ totalLabel }}</div>
        </div>
        <div class="text-ink text-right">
          <div class="text-sm text-mute">{{ t('members') }}</div>
          <div class="text-xl font-bold">{{ members.length }}</div>
        </div>
      </div>
    </div>
    <div v-if="canViewMine" class="card mt-4">
      <MyAccountPanel :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
        :trip="trip" :display-currency="displayCurrency" @update:displayCurrency="$emit('update:displayCurrency', $event)" :can-claim-member="canClaimMember" :t="t" @members="$emit('show-members')" />
    </div>
    <div class="flex-1 overflow-hidden p-4 grid grid-cols-3 gap-2">
      <div id="desktop-members" class="card">
        <MembersPanel :read-only="readOnly"
          :key="activeId || 'local'"
          :cloud-trip="!!activeId" :user="user" :role="role" :people="people" :my-claim-id="myClaimId" :claim-busy="claimBusy"
          @claim="$emit('claim', $event)" @unclaim="$emit('unclaim', $event)"
          :members="members"
          :newMember="newMember"
          :t="t"
          @update:newMember="$emit('update:newMember', $event)"
          @add-member="$emit('add-member')"
          @remove-member="$emit('remove-member', $event)"
        />
      </div>
      <div class="card">
        <AddExpensePanel :read-only="readOnly"
          :members="members"
          :amount="newExpense.amount"
          :currency="newExpense.currency" :trip="trip"
          :paidBy="newExpense.paidBy"
          :description="newExpense.description"
          :sharedWith="newExpense.sharedWith"
          :t="t"
          @update:amount="val => (newExpense.amount = val)"
          @update:currency="val => (newExpense.currency = val)"
          @update:paidBy="val => (newExpense.paidBy = val)"
          @update:description="val => (newExpense.description = val)"
          @toggle-participant="toggleParticipant"
          @submit="$emit('submit')"
        />
      </div>
      <div class="card">
        <SettlementPanel
          :members="members"
          :expenses="expenses"
          :totalExpenses="totalExpenses"
          :perPersonAverage="perPersonAverage"
          :expenseBreakdown="expenseBreakdown"
          :finalSettlements="finalSettlements"
          :trip="trip" :displayCurrency="displayCurrency"
          @update:displayCurrency="$emit('update:displayCurrency', $event)"
          :memberNames="memberNames"
          :t="t"
          leftAlign
        />
      </div>
      <div class="card col-span-3">
        <ExpensesPanel :read-only="readOnly"
          :expenses="expenses"
          :trip="trip"
          :t="t"
          :memberNames="memberNames"
          grid
          @remove="$emit('remove-expense', $event)" @edit="$emit('edit', $event)"
        />
      </div>
    </div>
  </div>
</template>
<script setup>
import AuthButton from './AuthButton.vue'
import TripSwitcher from './TripSwitcher.vue'
import OfficialRates from './OfficialRates.vue'
import MembersPanel from './MembersPanel.vue'
import AddExpensePanel from './AddExpensePanel.vue'
import ExpensesPanel from './ExpensesPanel.vue'
import SettlementPanel from './SettlementPanel.vue'
import MyAccountPanel from './MyAccountPanel.vue'
const props = defineProps({
  t: Function, language: String, isAdmin: Boolean, pendingCount: Number, canClearData: Boolean, syncBusy: Boolean,
  authConfigured: Boolean, accessBlocked: Boolean, user: Object, authBusy: Boolean, authError: String,
  quotaMessage: String, cloudUser: { type: [Boolean, Object], default: null }, readOnly: Boolean, cloudTrips: Array, role: String, activeId: String,
  trip: Object, syncStatus: String, syncDialog: Object, syncError: String, ratesLoading: Boolean, rateStatus: String,
  banner: String, members: Array, expenses: Array, totalLabel: String, canViewMine: Boolean, myClaimId: String,
  memberNames: Object, displayCurrency: String, canClaimMember: Boolean, newMember: String, claimBusy: Boolean,
  people: Array, newExpense: Object, totalExpenses: Number, perPersonAverage: Number, expenseBreakdown: Object, finalSettlements: Object,
})
defineEmits(['admin', 'language', 'clear', 'open-cloud', 'show-login', 'sign-out', 'select', 'new', 'rename', 'retry', 'share', 'people', 'delete', 'upload', 'refresh', 'clear-banner', 'update:displayCurrency', 'show-members', 'update:newMember', 'add-member', 'remove-member', 'claim', 'unclaim', 'submit', 'remove-expense', 'edit'])
function toggleParticipant(member) {
  const idx = props.newExpense.sharedWith.indexOf(member)
  if (idx === -1) props.newExpense.sharedWith.push(member)
  else props.newExpense.sharedWith.splice(idx, 1)
}
</script>
