<template>
  <div class="mobile-shell" :style="viewportHeight ? { height: viewportHeight + 'px' } : undefined">
    <MobileHeader :quota-message="quotaMessage" :is-admin="isAdmin" :pending-count="pendingCount" :cloud-blocked="accessBlocked" @admin="$emit('admin')" @access="$emit('open-cloud')" :configured="authConfigured" :user="user" :auth-busy="authBusy"
      :name="trip.name" :active-id="activeId" :status="syncStatus" :role="role" :read-only="readOnly"
      :trips="cloudTrips" :busy="syncBusy || !!syncDialog" :language="language" :t="t"
      @sign-in="$emit('show-login')" @sign-out="$emit('sign-out')" @language="$emit('language')"
      @select="$emit('select', $event)" @new="$emit('new')" @upload="$emit('upload')" @rename="$emit('rename', $event)"
      @share="$emit('share')" @people="$emit('people')" @delete="$emit('delete')" @restore="$emit('clear')" />
    <main ref="page" class="mobile-page flex-1 min-h-0 min-w-0 overflow-y-auto" :aria-label="t(tabs.find(tab => tab.key === activeTab).labelKey)">
      <div v-if="banner || readOnly || authError || abnormalSync" class="px-4 py-2 text-sm text-mute space-y-1" aria-live="polite">
        <p v-if="banner" role="alert">{{ t(banner) }} <button class="min-h-11 px-2 underline" @click="$emit('clear-banner')">{{ t('close') }}</button></p>
        <p v-if="readOnly">{{ t('readOnly') }}</p>
        <p v-if="authError" role="alert" class="break-words">{{ t('authError') }} ({{ authError }}) <button class="min-h-11 px-2 underline" @click="$emit('show-login')">{{ t('signIn') }}</button></p>
        <p v-if="abnormalSync" :role="syncStatus === 'error' ? 'alert' : 'status'" class="break-words">
          {{ t(syncStatusKey) }}
          <template v-if="syncError"> · {{ t('syncErrorDetail') }} ({{ syncError }})</template>
          <button v-if="syncStatus === 'error'" class="min-h-11 px-2 underline" @click="$emit('retry')">{{ t('retrySync') }}</button>
        </p>
      </div>
      <p v-if="syncBusy && activeId" role="status" class="p-4 text-mute">{{ t('cloudLoading') }}</p>
      <div v-else :key="activeId || 'local'" class="p-3 pb-8">
        <div :data-page="activeTab" class="card min-w-0">
          <MembersPanel :read-only="readOnly"
            :key="activeId || 'local'"
            :cloud-trip="!!activeId" :user="user" :role="role" :people="people" :my-claim-id="myClaimId" :claim-busy="claimBusy"
            @claim="$emit('claim', $event)" @unclaim="$emit('unclaim', $event)"
            v-if="activeTab === 'members'"
            :members="members"
            :newMember="newMember"
            :t="t"
            @update:newMember="$emit('update:newMember', $event)"
            @add-member="$emit('add-member')"
            @remove-member="$emit('remove-member', $event)"
          />
          <AddExpensePanel :read-only="readOnly"
            v-else-if="activeTab === 'add'"
            :mobile="true" :rates-loading="ratesLoading" :rate-status="rateStatus" @refresh="$emit('refresh')"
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
          <ExpensesPanel :read-only="readOnly"
            v-else-if="activeTab === 'expenses'"
            :expenses="expenses"
            :trip="trip"
            :t="t"
            :memberNames="memberNames"
            @remove="$emit('remove-expense', $event)" @edit="$emit('edit', $event)"
          />
          <MyAccountPanel v-else-if="activeTab === 'mine' && canViewMine"
            :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
            :trip="trip" :display-currency="displayCurrency" @update:displayCurrency="$emit('update:displayCurrency', $event)" :can-claim-member="canClaimMember" :t="t" @members="$emit('show-members')" />
          <SettlementPanel
            v-else-if="activeTab === 'settlement'"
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
          />
        </div>
      </div>
    </main>
    <nav class="mobile-nav shrink-0 relative z-20 bg-card border-t border-line" :aria-label="t('primaryNav')">
      <div class="flex justify-around">
        <button
          v-for="tab in visibleTabs"
          :key="tab.key"
          @click="$emit('update:activeTab', tab.key)"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
          :class="[
            'flex-1 min-w-0 h-14 flex flex-col items-center justify-center gap-1 rounded-none transition-all',
            activeTab === tab.key
              ? `${tab.activeClass} text-ink border-t-2 ${tab.borderClass}`
              : 'bg-transparent text-mute'
          ]"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="tab.iconPath" /></svg>
          <span class="text-[11px] whitespace-nowrap leading-tight text-center">{{ t(tab.labelKey) }}</span>
        </button>
      </div>
    </nav>
  </div>
</template>
<script setup>
import { ref, watch } from 'vue'
import MobileHeader from './MobileHeader.vue'
import MembersPanel from './MembersPanel.vue'
import AddExpensePanel from './AddExpensePanel.vue'
import ExpensesPanel from './ExpensesPanel.vue'
import SettlementPanel from './SettlementPanel.vue'
import MyAccountPanel from './MyAccountPanel.vue'
import { tabs } from '../config/tabs'
const props = defineProps({
  t: Function, language: String, isAdmin: Boolean, pendingCount: Number, accessBlocked: Boolean, authConfigured: Boolean,
  user: Object, authBusy: Boolean, quotaMessage: String, trip: Object, activeId: String, syncStatus: String, role: String,
  readOnly: Boolean, cloudTrips: Array, syncBusy: Boolean, syncDialog: Object, viewportHeight: Number, activeTab: String,
  banner: String, authError: String, abnormalSync: Boolean, syncStatusKey: String, syncError: String, members: Array,
  newMember: String, claimBusy: Boolean, myClaimId: String, people: Array, ratesLoading: Boolean, rateStatus: String,
  newExpense: Object, expenses: Array, memberNames: Object, canViewMine: Boolean, displayCurrency: String,
  canClaimMember: Boolean, totalExpenses: Number, perPersonAverage: Number, expenseBreakdown: Object, finalSettlements: Object,
  visibleTabs: Array,
})
defineEmits(['admin', 'open-cloud', 'show-login', 'sign-out', 'language', 'select', 'new', 'upload', 'rename', 'share', 'people', 'delete', 'clear', 'clear-banner', 'retry', 'update:newMember', 'add-member', 'remove-member', 'claim', 'unclaim', 'refresh', 'submit', 'remove-expense', 'edit', 'update:displayCurrency', 'show-members', 'update:activeTab'])
const page = ref(null)
watch(() => [props.activeTab, props.activeId], () => { if (page.value) page.value.scrollTop = 0 })
function toggleParticipant(member) {
  const idx = props.newExpense.sharedWith.indexOf(member)
  if (idx === -1) props.newExpense.sharedWith.push(member)
  else props.newExpense.sharedWith.splice(idx, 1)
}
</script>
<style scoped>
.mobile-shell { height: 100vh; height: 100svh; height: 100dvh; display: flex; flex-direction: column; padding-top: env(safe-area-inset-top); padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); background: var(--bg); color: var(--text); }
.mobile-page { overscroll-behavior-y: contain; scroll-padding-block: 1rem 5rem; }
.mobile-nav { padding-bottom: env(safe-area-inset-bottom); }
</style>
