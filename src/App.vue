<template>
  <div :class="isDesktop ? 'min-h-screen' : 'mobile-shell'" :style="!isDesktop && viewportHeight ? { height: viewportHeight + 'px' } : undefined" class="bg-gradient-to-br from-slate-900 via-blue-900 to-indigo-900 relative overflow-hidden">
    <!-- 背景裝飾元素 -->
    <div class="absolute inset-0 overflow-hidden pointer-events-none">
      <div class="absolute -top-20 -right-20 w-40 h-40 bg-gradient-to-r from-blue-500/10 to-indigo-500/10 rounded-full blur-2xl"></div>
      <div class="absolute -bottom-20 -left-20 w-40 h-40 bg-gradient-to-r from-indigo-500/10 to-purple-500/10 rounded-full blur-2xl"></div>
    </div>

    <AccessAdmin v-if="adminOpen && isAdmin" :rows="accessRows" :loading="adminLoading" :error="adminError" :busy="adminBusy" :t="t" @close="adminOpen = false" @decide="accessAdmin.decide" @retry="accessAdmin.retry" />
    <AccessBanner v-if="user && !accessBlocked && ['none', 'pending', 'error'].includes(accessStatus)" :status="accessStatus" :busy="accessBusy" :error="accessError" :t="t" @apply="access.request" @retry="access.retry" />
    <SyncDialog :quota-message="quotaMessage" :plan="syncDialog" :busy="false" :t="t" @choose="sync.choose" />
    <ToastHost :toasts="toasts" :t="t" @dismiss="toast.dismiss" />
    <RemovedTripPage :quota-message="quotaMessage" v-if="removedTrip" :removed="removedTrip" :trips="cloudTrips.filter(trip => trip.id !== removedTrip.id)" :local-trip="tripSource.getLocalTrip().trip" :busy="syncBusy" :error="syncError" :t="t" @select="sync.selectTrip" @local="chooseLocal" @new="sync.newTrip" @home="sync.goHome" @sign-out="auth.signOut" />
    <EntryPage :quota-message="quotaMessage" v-else-if="entryPage" :mode="entryPage" :join="join" :access-status="accessStatus" :access-error="accessError" :is-admin="isAdmin" :pending-count="pendingCount" :busy="authBusy || syncBusy || accessBusy" :error="authError || syncError" :banner="banner" :t="t"
      @apply="access.request" @retry-access="access.retry" @admin="adminOpen = true" @sign-in="signIn" @sign-out="auth.signOut" @local="chooseLocal" @retry-join="sync.retryJoin" @new="sync.newTrip" @retry="sync.retry" />
    <template v-else>
    <!-- 桌面版 Header -->
    <header v-if="isDesktop" class="relative z-10 bg-gradient-to-r from-slate-800/90 via-blue-900/90 to-indigo-900/90 backdrop-blur-xl border-b border-white/10 shadow-2xl">
      <div class="w-full px-4 sm:px-6 lg:px-8">
        <div class="flex justify-between items-center h-20">
          <div class="flex items-center gap-4">
            <div class="relative">
              <div class="w-12 h-12 bg-gradient-to-br from-blue-400 via-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center shadow-2xl shadow-blue-500/25 relative overflow-hidden">
                <div class="absolute inset-0 bg-gradient-to-tr from-white/20 to-transparent"></div>
                <svg class="w-6 h-6 text-white relative z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
                </svg>
              </div>
              <div class="absolute -inset-2 bg-gradient-to-br from-blue-400/20 to-purple-600/20 rounded-2xl blur-lg"></div>
            </div>
            <div>
              <h1 class="text-2xl bg-gradient-to-r from-white via-blue-100 to-indigo-200 bg-clip-text text-transparent font-bold">
                {{ t('title') }}
              </h1>
              <p class="text-sm text-blue-200/70">{{ t('tagline') }}</p>
            </div>
          </div>
          
          <div class="flex items-center gap-3">
            <button v-if="isAdmin" class="min-h-11 rounded-lg border border-white/20 px-4 text-white" @click="adminOpen = true">{{ t('cloudUsers') }} <span class="rounded bg-blue-600 px-2">{{ pendingCount }}</span></button>
            <button
              @click="toggleLanguage"
              class="flex items-center gap-3 border border-white/20 bg-white/5 text-white hover:bg-white/10 backdrop-blur-sm transition-all duration-300 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 px-4 py-2 rounded-lg"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
              </svg>
              <span class="font-medium">{{ language === 'zh' ? 'English' : '中文' }}</span>
            </button>
            
            <button
              v-if="canClearData" :disabled="syncBusy" @click="requestClearData"
              class="flex items-center gap-3 border border-red-300/40 bg-red-950/40 text-red-200 hover:bg-red-900/50 px-4 py-2 rounded-lg disabled:opacity-50"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span class="font-medium">{{ t('clearAllData') }}</span>
            </button>
          </div>
        </div>
      </div>
      <div v-if="auth.configured" class="relative px-4 pb-2">
        <button v-if="accessBlocked" class="min-h-11 px-3 text-blue-100 underline" @click="entry.openCloud">{{ t('accessTitle') }}</button>
        <AuthButton :configured="auth.configured" :user="user" :busy="authBusy" :error="authError" :t="t" @sign-in="entry.showLogin" @sign-out="auth.signOut" />
      </div>
    </header>

    <MobileHeader v-else :quota-message="quotaMessage" :is-admin="isAdmin" :pending-count="pendingCount" :cloud-blocked="accessBlocked" @admin="adminOpen = true" @access="entry.openCloud" :configured="auth.configured" :user="user" :auth-busy="authBusy"
      :name="trip.name" :active-id="activeId" :status="syncStatus" :role="role" :read-only="readOnly"
      :trips="cloudTrips" :busy="syncBusy || !!syncDialog" :language="language" :t="t"
      @sign-in="entry.showLogin" @sign-out="auth.signOut" @language="toggleLanguage"
      @select="sync.selectTrip" @new="sync.newTrip" @upload="sync.uploadLocal" @rename="renameTrip"
      @share="shareOpen = true" @people="peopleOpen = true" @delete="deleteOpen = true" @restore="requestClearData" />
    <TripSwitcher :quota-message="quotaMessage" v-if="isDesktop && cloudUser" :read-only="readOnly" :trips="cloudTrips" :role="role" :active-id="activeId" :name="trip.name" :status="syncStatus" :busy="syncBusy || !!syncDialog" :error="syncError" :t="t" @select="sync.selectTrip" @new="sync.newTrip" @rename="renameTrip" @retry="sync.retry" @share="shareOpen = true" @people="peopleOpen = true" @delete="deleteOpen = true" @upload="sync.uploadLocal" />
    <ShareDialog v-if="shareOpen && (role === 'owner' || role === 'editor') && activeId" :open="shareOpen" :trip-id="activeId" :name="trip.name" :user="user" :role="role" :people="people" :store="sync.store" :t="t" @close="shareOpen = false" />
    <PeopleDialog v-if="peopleOpen && activeId" :open="peopleOpen" :trip-id="activeId" :name="trip.name" :people="people" :role="role" :user="user" :store="sync.store" :t="t" @close="peopleOpen = false" @leave="sync.leave" />
    <ConfirmDialog v-if="deleteOpen && role === 'owner' && activeId" :open="deleteOpen" :title="t('deleteTrip')" :message="t('deleteTripConfirm').replace('{name}', trip.name || t('untitled'))" :t="t" :busy="deleting" :error="syncError" @cancel="deleteOpen = false" @confirm="deleteCloudTrip" />
    <ClearDataDialog v-if="clearDataOpen && canClearData" :name="trip.name" :t="t" @cancel="clearDataOpen = false" @confirm="clearData" />
    <EditExpenseDialog v-if="editingExpense && !readOnly" :key="editingExpense.id" :expense="editingExpense" :trip="trip" :read-only="readOnly" :t="t" @close="editingId = ''" @save="saveExpense" />
    <OfficialRates v-if="isDesktop" :read-only="readOnly" :trip="trip" :t="t" :loading="ratesLoading" :status="rateStatus" @refresh="refreshRates(true)" />

    <!-- Only the middle pane scrolls; nav is a sibling, never an overlay. -->
    <main v-if="!isDesktop" ref="mobilePage" class="mobile-page flex-1 min-h-0 min-w-0 overflow-y-auto" :aria-label="t(tabs.find(tab => tab.key === activeTab).labelKey)">
      <div v-if="banner || readOnly || authError || abnormalSync" class="px-4 py-2 text-sm text-blue-100 space-y-1" aria-live="polite">
        <p v-if="banner" role="alert">{{ t(banner) }} <button class="min-h-11 px-2 underline" @click="banner = ''">{{ t('close') }}</button></p>
        <p v-if="readOnly">{{ t('readOnly') }}</p>
        <p v-if="authError" role="alert" class="break-words">{{ t('authError') }} ({{ authError }}) <button class="min-h-11 px-2 underline" @click="entry.showLogin">{{ t('signIn') }}</button></p>
        <p v-if="abnormalSync" :role="syncStatus === 'error' ? 'alert' : 'status'" class="break-words">
          {{ t(syncStatusKey) }}
          <template v-if="syncError"> · {{ t('syncErrorDetail') }} ({{ syncError }})</template>
          <button v-if="syncStatus === 'error'" class="min-h-11 px-2 underline" @click="sync.retry">{{ t('retrySync') }}</button>
        </p>
      </div>
      <p v-if="syncBusy && activeId" role="status" class="p-4 text-blue-100">{{ t('cloudLoading') }}</p>
      <div v-else :key="activeId || 'local'" class="p-3 pb-8">
        <div :data-page="activeTab" class="min-w-0 bg-white/5 rounded-2xl border border-white/10 shadow-xl">
          <!-- 成員管理頁 -->
          <MembersPanel :read-only="readOnly"
            :key="activeId || 'local'"
            :cloud-trip="!!activeId" :user="user" :role="role" :people="people" :my-claim-id="myClaimId" :claim-busy="claimBusy"
            @claim="claimMember" @unclaim="unclaimMember"
            v-if="activeTab === 'members'"
            :members="members"
            :newMember="newMember"
            :t="t"
            @update:newMember="val => (newMember = val)"
            @add-member="addMember"
            @remove-member="handleRemoveMember"
          />

          <!-- 新增花費頁 -->
          <AddExpensePanel :read-only="readOnly"
            v-else-if="activeTab === 'add'"
            :mobile="true" :rates-loading="ratesLoading" :rate-status="rateStatus" @refresh="refreshRates(true)"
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
            @toggle-participant="member => {
              const idx = newExpense.sharedWith.indexOf(member)
              if (idx === -1) newExpense.sharedWith.push(member)
              else newExpense.sharedWith.splice(idx, 1)
            }"
            @submit="submitNewExpense"
          />

          <!-- 消費明細頁 -->
          <ExpensesPanel :read-only="readOnly"
            v-else-if="activeTab === 'expenses'"
            :expenses="expenses"
            :trip="trip"
            :t="t"
            :memberNames="memberNames"
            @remove="removeExpense" @edit="editingId = $event"
          />

          <MyAccountPanel v-else-if="activeTab === 'mine' && canViewMine"
            :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
            :trip="trip" v-model:displayCurrency="displayCurrency" :can-claim-member="canClaimMember" :t="t" @members="showMembers" />

          <!-- 結算明細頁 -->
          <SettlementPanel
            v-else-if="activeTab === 'settlement'"
            :members="members"
            :expenses="expenses"
            :totalExpenses="totalExpenses"
            :perPersonAverage="perPersonAverage"
            :expenseBreakdown="expenseBreakdown"
            :finalSettlements="finalSettlements"
            :trip="trip" :displayCurrency="displayCurrency"
            @update:displayCurrency="val => (displayCurrency = val)"
            :memberNames="memberNames"
            :t="t"
          />
        </div>
      </div>
    </main>
    <nav v-if="!isDesktop" class="mobile-nav shrink-0 relative z-20 bg-slate-900 border-t border-white/10" :aria-label="t('primaryNav')">
      <div class="flex justify-around">
        <button
          v-for="tab in visibleTabs"
          :key="tab.key"
          @click="activeTab = tab.key"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
          :class="[
            'flex-1 min-w-0 h-14 flex flex-col items-center justify-center gap-1 rounded-none transition-all',
            activeTab === tab.key
              ? `${tab.activeClass} text-white border-t-2 ${tab.borderClass}`
              : 'bg-transparent text-white/70'
          ]"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="tab.iconPath" /></svg>
          <span class="text-[11px] whitespace-nowrap leading-tight text-center">{{ t(tab.labelKey) }}</span>
        </button>
      </div>
    </nav>

    <!-- 桌面版內容 -->
    <div v-if="isDesktop" class="p-6">
      <p v-if="banner" role="alert" class="relative px-4 py-2 text-amber-200">{{ t(banner) }} <button @click="banner = ''">{{ t('close') }}</button></p>
      <p v-if="readOnly" class="relative px-4 py-2 text-blue-100 text-xs">{{ t('readOnly') }}</p>

      <div class="bg-white/10 backdrop-blur-xl border-b border-white/20 px-4 py-3 lg:px-6 lg:py-4">
        <div class="flex justify-between items-center">
          <div class="text-white">
            <div class="text-sm text-white/70">{{ t('totalExpenses') }}</div>
            <div class="text-xl font-bold">{{ totalLabel }}</div>
          </div>
          <div class="text-white text-right">
            <div class="text-sm text-white/70">{{ t('members') }}</div>
            <div class="text-xl font-bold">{{ members.length }}</div>
          </div>
        </div>
      </div>


      <div v-if="canViewMine" class="bg-white/5 rounded-2xl border border-white/10 mt-4">
        <MyAccountPanel :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
          :trip="trip" v-model:displayCurrency="displayCurrency" :can-claim-member="canClaimMember" :t="t" @members="showMembers" />
      </div>
      <!-- 分頁內容 -->
      <div class="flex-1 overflow-hidden p-4 grid grid-cols-3 gap-2">
        <div id="desktop-members" class="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 shadow-xl">
          <MembersPanel :read-only="readOnly"
            :key="activeId || 'local'"
            :cloud-trip="!!activeId" :user="user" :role="role" :people="people" :my-claim-id="myClaimId" :claim-busy="claimBusy"
            @claim="claimMember" @unclaim="unclaimMember"
            :members="members"
            :newMember="newMember"
            :t="t"
            @update:newMember="val => (newMember = val)"
            @add-member="addMember"
            @remove-member="handleRemoveMember"
          />
        </div>

        <div class="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 shadow-xl">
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
            @toggle-participant="member => {
              const idx = newExpense.sharedWith.indexOf(member)
              if (idx === -1) newExpense.sharedWith.push(member)
              else newExpense.sharedWith.splice(idx, 1)
            }"
            @submit="submitNewExpense"
          />
        </div>  

        <div class="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 shadow-xl">
          <SettlementPanel
            :members="members"
            :expenses="expenses"
            :totalExpenses="totalExpenses"
            :perPersonAverage="perPersonAverage"
            :expenseBreakdown="expenseBreakdown"
            :finalSettlements="finalSettlements"
            :trip="trip" :displayCurrency="displayCurrency"
            @update:displayCurrency="val => (displayCurrency = val)"
            :memberNames="memberNames"
            :t="t"
            leftAlign
          />
        </div>

        <div class="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 shadow-xl col-span-3">
          <ExpensesPanel :read-only="readOnly"
            :expenses="expenses"
            :trip="trip"
            :t="t"
            :memberNames="memberNames"
            grid
            @remove="removeExpense" @edit="editingId = $event"
          />
        </div>

      </div>
    </div>
    </template>
  </div>
</template>

<script setup>
import { countOwnedCloudTrips, tripLimitReached, tripLimitMessage } from './lib/tripQuota'
import { defineAsyncComponent } from 'vue'
import AccessBanner from './components/AccessBanner.vue'
import { useAccess } from './composable/useAccess'
import { useAccessAdmin } from './composable/useAccessAdmin'
import EntryPage from './components/EntryPage.vue'
import RemovedTripPage from './components/RemovedTripPage.vue'
import ToastHost from './components/ToastHost.vue'
import { useToast } from './composable/useToast'
import { useEntryMode } from './lib/entryMode'
import { createLineRedirect } from './lib/inAppBrowser'
import AuthButton from './components/AuthButton.vue'
import MobileHeader from './components/MobileHeader.vue'
import ClearDataDialog from './components/ClearDataDialog.vue'
import SyncDialog from './components/SyncDialog.vue'
import TripSwitcher from './components/TripSwitcher.vue'
import { useAuth } from './composable/useAuth'
import { useCloudSession } from './composable/useCloudSession'
import MembersPanel from './components/MembersPanel.vue'
import AddExpensePanel from './components/AddExpensePanel.vue'
import ExpensesPanel from './components/ExpensesPanel.vue'
import EditExpenseDialog from './components/EditExpenseDialog.vue'
import SettlementPanel from './components/SettlementPanel.vue'
import MyAccountPanel from './components/MyAccountPanel.vue'
import OfficialRates from './components/OfficialRates.vue'
import { SUPPORTED_CURRENCIES } from './config/currencies'
import { formatMoney } from './lib/money'
import { fetchOfficialRates, getOfficialRate } from './lib/fx'
import { tabs } from './config/tabs'
import { useLanguage } from './composable/useLanguage'
import { useTrip } from './composable/useTrip'
import { getTotal, getOwedBreakdown, getFinalSettlements } from './lib/settlement'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'

const AccessAdmin = defineAsyncComponent(() => import('./components/AccessAdmin.vue'))
const ShareDialog = defineAsyncComponent(() => import('./components/ShareDialog.vue'))
const PeopleDialog = defineAsyncComponent(() => import('./components/PeopleDialog.vue'))
const ConfirmDialog = defineAsyncComponent(() => import('./components/ConfirmDialog.vue'))

// 語言相關（composable）
const { language, t, toggleLanguage } = useLanguage()

const tripSource = useTrip()
const { readOnly, trip, members, expenses, renameTrip, addMember: addTripMember, removeMember, addExpense: addNewExpense, removeExpense, updateExpense, restoreDefaults, applyOfficialRates } = tripSource
const editingId = ref('')
const editingExpense = computed(() => expenses.value.find(expense => expense.id === editingId.value))
function saveExpense(id, patch) {
  if (updateExpense(id, patch)) editingId.value = ''
}
watch([() => trip.value.id, readOnly], () => { editingId.value = '' })
const auth = useAuth()
const { user, status: authStatus, error: authError } = auth
const access = useAccess(auth)
const { status: accessStatus, error: accessError, busy: accessBusy, isAdmin, cloudUser, blocked: accessBlocked } = access
const accessAdmin = useAccessAdmin(auth)
const { rows: accessRows, loading: adminLoading, error: adminError, busy: adminBusy, pendingCount } = accessAdmin
const adminOpen = ref(false)
watch(isAdmin, value => { if (!value) adminOpen.value = false })
const toast = useToast()
const { toasts } = toast
const sync = useCloudSession(auth, tripSource, { access, onTripDeleted: name => toast.show('tripDeletedToast', { name }) })
const { role, people, myClaimId, banner, join, removedTrip, trips: cloudTrips, activeId, status: syncStatus, error: rawSyncError, quotaCount, dialog: syncDialog, busy: syncBusy } = sync
const quotaMessage = computed(() => {
  const count = Math.max(quotaCount.value, countOwnedCloudTrips(cloudTrips.value, user.value?.uid))
  return tripLimitReached(count, user.value) ? tripLimitMessage(t, count) : ''
})
const syncError = computed(() => rawSyncError.value === 'cloud/trip-limit' ? quotaMessage.value : rawSyncError.value)
const entry = useEntryMode(auth)
const authBusy = computed(() => authStatus.value === 'loading' && !entry.timedOut.value)
const entryPage = computed(() => {
  if (removedTrip?.value) return 'removed'
  if (entry.mode.value === 'checking') return 'checking'
  if (user.value && entry.mode.value === 'cloud' && accessStatus.value === 'loading') return 'loading'
  if (entry.mode.value !== 'local' && accessBlocked.value) return 'access'
  if ((join.value && !(entry.mode.value === 'local' && accessBlocked.value)) || entry.mode.value === 'login') return 'login'
  if (entry.mode.value === 'cloud' && (syncBusy.value || !activeId.value || (sync.tripDoc && !sync.tripDoc.value))) {
    return ['home', 'error'].includes(syncStatus.value) && !syncBusy.value ? 'home' : 'loading'
  }
  return ''
})
async function signIn() { entry.timedOut.value = false; await auth.signIn() }
async function chooseLocal() { await sync.useLocal({ preserveInvite: accessBlocked.value }); entry.chooseLocal() }
const redirectLine = createLineRedirect()
watch([entry.mode, join], () => {
  if (entry.mode.value === 'login') redirectLine()
}, { flush: 'post' })
const clearDataOpen = ref(false)
const canClearData = computed(() => !readOnly.value && (!activeId.value || role.value === 'owner'))
watch([activeId, () => trip.value.id, () => trip.value.name, () => user.value?.uid, role, readOnly], () => { clearDataOpen.value = false })
const shareOpen = ref(false), peopleOpen = ref(false), deleteOpen = ref(false), deleting = ref(false)
watch(activeId, id => {
  shareOpen.value = peopleOpen.value = deleteOpen.value = false
  if (id) entry.openCloud()
})
async function deleteCloudTrip() {
  deleting.value = true
  try { if (await sync.deleteActiveTrip()) deleteOpen.value = false } finally { deleting.value = false }
}
const displayCurrency = ref(trip.value.baseCurrency)
const ratesLoading = ref(false)
const rateStatus = ref('')
const defaultExpenseCurrency = () => SUPPORTED_CURRENCIES.includes(trip.value.baseCurrency) ? trip.value.baseCurrency : 'TWD'
const newMember = ref('')
const memberNames = computed(() => Object.fromEntries(members.value.map(member => [member.id, member.name])))
const addMember = () => {
  if (addTripMember(newMember.value)) newMember.value = ''
}
const claimBusy = ref(false)
async function claimMember(memberId) {
  claimBusy.value = true
  try { await sync.claimMember(memberId) } finally { claimBusy.value = false }
}
async function unclaimMember(uid) {
  claimBusy.value = true
  try { await sync.unclaimMember(uid) } finally { claimBusy.value = false }
}
const handleRemoveMember = async (member) => {
  if (readOnly.value) return
  if (expenses.value.some(expense => expense.paidBy === member.id || expense.sharedWith.includes(member.id))) {
    alert(t('memberInUse').replace('{name}', member.name)); return
  }
  const id = trip.value.id, cloudId = activeId.value, uid = user.value?.uid
  // An editor may delete another account's unused row even when clearing its claim
  // is denied. The owner/account can subsequently remove the orphaned claim doc.
  if (activeId.value && member.claimedBy) await sync.unclaimMember(member.claimedBy)
  if (trip.value.id !== id || activeId.value !== cloudId || user.value?.uid !== uid) return
  if (!removeMember(member.id)) alert(t('memberInUse').replace('{name}', member.name))
}

const newExpense = ref({
  amount: '',
  paidBy: '',
  description: '',
  sharedWith: [], currency: defaultExpenseCurrency(),
})

// Member ids and currency choices belong to one trip/account.
watch(() => `${user.value?.uid || ''}:${activeId.value}:${trip.value.id}`, () => {
  newMember.value = ''
  newExpense.value = { amount: '', paidBy: '', description: '', sharedWith: [], currency: defaultExpenseCurrency() }
  displayCurrency.value = trip.value.baseCurrency
  rateStatus.value = ''
  if (user.value && activeId.value) refreshRates(false)
})

const isDesktop = ref(typeof window !== 'undefined' && window.innerWidth >= 1024)
const activeTab = ref('add')
const mobilePage = ref(null), viewportHeight = ref(0)
// Viewers can claim themselves too; match the members panel, independent of edit access.
const canClaimMember = computed(() => !!(activeId.value && user.value && !myClaimId.value && members.value.some(member => !member.claimedBy)))
const canViewMine = computed(() => !!(auth.configured && user.value && activeId.value))
const visibleTabs = computed(() => tabs.filter(tab =>
  (tab.key !== 'mine' || canViewMine.value) && (tab.key !== 'add' || !(canViewMine.value && role.value === 'viewer'))))
watch(visibleTabs, available => {
  if (!available.some(tab => tab.key === activeTab.value)) activeTab.value = activeTab.value === 'mine' ? 'members' : 'expenses'
}, { immediate: true })
watch([activeTab, activeId], () => { if (mobilePage.value) mobilePage.value.scrollTop = 0 })
const abnormalSync = computed(() => ['loading', 'syncing', 'offline', 'error'].includes(syncStatus.value))
const syncStatusKey = computed(() => ({ loading: 'cloudLoading', syncing: 'syncing', offline: 'offline', error: 'syncError' })[syncStatus.value])
watch(() => [canViewMine.value, activeId.value, myClaimId.value], ([visible, id, claim], previous) => {
  if (activeTab.value === 'mine' && (!visible || (previous && (id !== previous[1] || (previous[2] && !claim))))) activeTab.value = 'members'
})
function showMembers() {
  activeTab.value = 'members'
  if (isDesktop.value) document.getElementById('desktop-members')?.scrollIntoView({ behavior: 'smooth' })
}

const totalExpenses = computed(() => getTotal(expenses.value))
const totalLabel = computed(() => {
  const amount = formatMoney(totalExpenses.value, trip.value.baseCurrency)
  return trip.value.baseCurrency === 'TWD' && expenses.value.some(expense => expense.currency !== 'TWD')
    ? t('convertedTotal').replace('{amount}', amount) : amount
})
const perPersonAverage = computed(() => members.value.length ? totalExpenses.value / members.value.length : 0)
const expenseBreakdown = computed(() => getOwedBreakdown(expenses.value))
const finalSettlements = computed(() => getFinalSettlements(expenses.value))

// 響應式檢測
const checkScreenSize = () => {
  isDesktop.value = window.innerWidth >= 1024
}

const updateViewport = () => { viewportHeight.value = window.visualViewport?.height || 0 }
onMounted(() => {
  auth.start()
  checkScreenSize()
  updateViewport()
  window.visualViewport?.addEventListener('resize', updateViewport)
  window.addEventListener('resize', checkScreenSize)
  if (!entryPage.value) refreshRates(false)
  if (entry.mode.value === 'login') redirectLine()
})

onUnmounted(() => {
  entry.stop()
  access.stop(); accessAdmin.stop()
  auth.stop()
  sync.stop()
  window.removeEventListener('resize', checkScreenSize)
  window.visualViewport?.removeEventListener('resize', updateViewport)
})

// 表單提交
const submitNewExpense = () => {
  const ok = addNewExpense({
    amount: newExpense.value.amount,
    paidBy: newExpense.value.paidBy,
    description: newExpense.value.description,
    sharedWith: newExpense.value.sharedWith,
    currency: newExpense.value.currency,
  })
  if (!ok) {
    alert(!newExpense.value.sharedWith.length ? t('pleaseSelectParticipants') :
      getOfficialRate(newExpense.value.currency, trip.value) === null ? t('noRateForExpense') : t('invalidExpense'))
    return
  }
  newExpense.value = { amount: '', paidBy: '', description: '', sharedWith: [], currency: defaultExpenseCurrency() }
}


watch(entryPage, page => { if (!page) refreshRates(false) })
async function refreshRates(force = false) {
  if (entryPage.value || ratesLoading.value || readOnly.value) return
  ratesLoading.value = true
  rateStatus.value = ''
  // Ignore a response if the user resets the trip while the request is pending.
  const requestedTripId = trip.value.id
  try {
    const result = await fetchOfficialRates(trip.value.baseCurrency, { force })
    if (trip.value.id !== requestedTripId) return
    applyOfficialRates(result)
    rateStatus.value = result.stale ? 'staleRates' : ''
  } catch {
    if (trip.value.id === requestedTripId) rateStatus.value = 'ratesUnavailable'
  } finally {
    ratesLoading.value = false
    if (trip.value.id !== requestedTripId) refreshRates(false)
  }
}

// Recheck permission and the typed name when executing, including stale dialog events.
function requestClearData() {
  if (canClearData.value && !syncBusy.value) clearDataOpen.value = true
}
function clearData(typedName) {
  const expected = trip.value.name?.trim() || t('clearDataWord')
  if (!clearDataOpen.value || !canClearData.value || syncBusy.value || typedName?.trim() !== expected) return
  clearDataOpen.value = false
  restoreDefaults()
  newMember.value = ''
  newExpense.value = { amount: '', paidBy: '', description: '', sharedWith: [], currency: defaultExpenseCurrency() }
  displayCurrency.value = trip.value.baseCurrency
  rateStatus.value = ''
  refreshRates(false)
  toast.show('clearDataSuccess')
}

</script>

<style scoped>
.mobile-shell { height: 100vh; height: 100svh; height: 100dvh; display: flex; flex-direction: column; padding-top: env(safe-area-inset-top); padding-left: env(safe-area-inset-left); padding-right: env(safe-area-inset-right); }
.mobile-page { overscroll-behavior-y: contain; scroll-padding-block: 1rem 5rem; }
.mobile-nav { padding-bottom: env(safe-area-inset-bottom); }
</style>
