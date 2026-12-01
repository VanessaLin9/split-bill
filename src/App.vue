<template>
  <div class="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900 to-indigo-900 relative overflow-hidden">
    <!-- 背景裝飾元素 -->
    <div class="absolute inset-0 overflow-hidden pointer-events-none">
      <div class="absolute -top-20 -right-20 w-40 h-40 bg-gradient-to-r from-blue-500/10 to-indigo-500/10 rounded-full blur-2xl"></div>
      <div class="absolute -bottom-20 -left-20 w-40 h-40 bg-gradient-to-r from-indigo-500/10 to-purple-500/10 rounded-full blur-2xl"></div>
    </div>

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
              :disabled="readOnly" @click="restoreDefaultSettings"
              class="flex items-center gap-3 border border-white/20 bg-white/5 text-white hover:bg-white/10 backdrop-blur-sm transition-all duration-300 hover:scale-105 hover:shadow-lg hover:shadow-red-500/25 px-4 py-2 rounded-lg"
            >
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span class="font-medium">{{ t('restoreDefaults') }}</span>
            </button>
          </div>
        </div>
      </div>
      <div v-if="auth.configured" class="relative px-4 pb-2">
        <AuthButton :configured="auth.configured" :user="user" :busy="authStatus === 'loading'" :error="authError" :t="t" @sign-in="auth.signIn" @sign-out="auth.signOut" />
      </div>
    </header>

    <!-- 手機版 Header -->
    <header v-else class="bg-gradient-to-r from-slate-800/95 via-blue-900/95 to-indigo-900/95 backdrop-blur-xl border-b border-white/10 shadow-xl">
      <div class="px-4 py-4">
        <div class="flex justify-between items-center">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 bg-gradient-to-br from-blue-400 via-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
              <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
              </svg>
            </div>
            <div>
              <h1 class="text-lg bg-gradient-to-r from-white via-blue-100 to-indigo-200 bg-clip-text text-transparent font-bold">
                {{ t('title') }}
              </h1>
            </div>
          </div>
          
          <div class="flex items-center gap-2">
            <button
              @click="toggleLanguage"
              class="border border-white/20 bg-white/10 text-white hover:bg-white/20 backdrop-blur-sm text-sm px-3 py-2 rounded-lg flex items-center gap-2"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
              </svg>
              {{ language === 'zh' ? 'EN' : '中文' }}
            </button>
            
            <button
              :disabled="readOnly" @click="restoreDefaultSettings"
              class="border border-white/20 bg-white/10 text-white hover:bg-white/20 backdrop-blur-sm text-sm px-3 py-2 rounded-lg flex items-center gap-2"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span class="hidden sm:inline">{{ t('restoreDefaults') }}</span>
            </button>
          </div>
        </div>
      </div>
      <div v-if="auth.configured" class="relative px-4 pb-2">
        <AuthButton :configured="auth.configured" :user="user" :busy="authStatus === 'loading'" :error="authError" :t="t" @sign-in="auth.signIn" @sign-out="auth.signOut" />
      </div>
    </header>

    <TripSwitcher v-if="user" :trips="cloudTrips" :role="role" :active-id="activeId" :name="trip.name" :status="syncStatus" :busy="syncBusy || !!syncDialog" :error="syncError" :t="t" @select="sync.selectTrip" @new="sync.newTrip" @rename="renameTrip" @retry="sync.retry" @share="shareOpen = true" @people="peopleOpen = true" @delete="deleteOpen = true" @upload="sync.uploadLocal" />
    <p v-if="banner" role="alert" class="relative px-4 py-2 text-amber-200">{{ t(banner) }} <button @click="banner = ''">{{ t('close') }}</button></p>
    <p v-if="readOnly" class="relative px-4 py-2 text-blue-100 text-xs">{{ t('readOnly') }}</p>
    <JoinDialog v-if="join" :join="join" :busy="authStatus === 'loading'" :t="t" @sign-in="auth.signIn" @join="sync.confirmJoin" @close="sync.closeJoin" @retry="sync.retryJoin" />
    <ShareDialog v-if="shareOpen && (role === 'owner' || role === 'editor') && activeId" :open="shareOpen" :trip-id="activeId" :name="trip.name" :user="user" :role="role" :people="people" :store="sync.store" :t="t" @close="shareOpen = false" />
    <PeopleDialog v-if="peopleOpen && activeId" :open="peopleOpen" :trip-id="activeId" :name="trip.name" :people="people" :role="role" :user="user" :store="sync.store" :t="t" @close="peopleOpen = false" @leave="sync.leave" />
    <ConfirmDialog v-if="deleteOpen && role === 'owner' && activeId" :open="deleteOpen" :title="t('deleteTrip')" :message="t('deleteTripConfirm').replace('{name}', trip.name || t('untitled'))" :t="t" :busy="deleting" @cancel="deleteOpen = false" @confirm="deleteCloudTrip" />
    <SyncDialog :plan="syncDialog" :busy="false" :t="t" @choose="sync.choose" />
    <OfficialRates :read-only="readOnly" :trip="trip" :t="t" :loading="ratesLoading" :status="rateStatus" @refresh="refreshRates(true)" />

    <!-- 手機版內容 -->
    <div v-if="!isDesktop" class="flex flex-col h-screen bg-gradient-to-b from-slate-900 via-blue-900 to-indigo-900">
      <!-- 手機版摘要欄 -->
      <div class="bg-white/10 backdrop-blur-xl border-b border-white/20 px-4 py-3">
        <div class="flex justify-between items-center">
          <div class="text-white">
            <div class="text-sm text-white/70">{{ t('totalExpenses') }}</div>
            <div class="text-xl font-bold">{{ formatMoney(totalExpenses, trip.baseCurrency) }}</div>
          </div>
          <div class="text-white text-right">
            <div class="text-sm text-white/70">{{ t('members') }}</div>
            <div class="text-xl font-bold">{{ members.length }}</div>
          </div>
        </div>
      </div>

      <!-- 手機版分頁導航 -->
      <div class="bg-white/5 border-b border-white/10">
        <div class="flex justify-around">
          <button
            v-for="tab in visibleTabs"
            :key="tab.key"
            @click="activeTab = tab.key"
            :class="[
              'flex-1 min-w-0 h-14 flex flex-col items-center justify-center gap-1 rounded-none transition-all',
              activeTab === tab.key
                ? `${tab.activeClass} text-white border-b-2 ${tab.borderClass}`
                : 'bg-transparent text-white/70'
            ]"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="tab.iconPath" /></svg>
            <span class="text-[10px] sm:text-xs leading-tight text-center">{{ t(tab.labelKey) }}</span>
          </button>
        </div>
      </div>

      <!-- 分頁內容 -->
      <div class="flex-1 overflow-hidden p-4">
        <div class="bg-white/5 backdrop-blur-sm rounded-2xl border border-white/10 shadow-xl h-full overflow-y-auto">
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
            @remove="removeExpense"
          />

          <MyAccountPanel v-else-if="activeTab === 'mine' && canViewMine"
            :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
            :trip="trip" v-model:displayCurrency="displayCurrency" :t="t" @members="showMembers" />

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
    </div>

    <!-- 桌面版內容 -->
    <div v-else class="p-6">
      <div class="bg-white/10 backdrop-blur-xl border-b border-white/20 px-4 py-3 lg:px-6 lg:py-4">
        <div class="flex justify-between items-center">
          <div class="text-white">
            <div class="text-sm text-white/70">{{ t('totalExpenses') }}</div>
            <div class="text-xl font-bold">{{ formatMoney(totalExpenses, trip.baseCurrency) }}</div>
          </div>
          <div class="text-white text-right">
            <div class="text-sm text-white/70">{{ t('members') }}</div>
            <div class="text-xl font-bold">{{ members.length }}</div>
          </div>
        </div>
      </div>


      <div v-if="canViewMine" class="bg-white/5 rounded-2xl border border-white/10 mt-4">
        <MyAccountPanel :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
          :trip="trip" v-model:displayCurrency="displayCurrency" :t="t" @members="showMembers" />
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
            @remove="removeExpense"
          />
        </div>

      </div>
    </div>
  </div>
</template>

<script setup>
import { defineAsyncComponent } from 'vue'
const ShareDialog = defineAsyncComponent(() => import('./components/ShareDialog.vue'))
const JoinDialog = defineAsyncComponent(() => import('./components/JoinDialog.vue'))
const PeopleDialog = defineAsyncComponent(() => import('./components/PeopleDialog.vue'))
const ConfirmDialog = defineAsyncComponent(() => import('./components/ConfirmDialog.vue'))
import AuthButton from './components/AuthButton.vue'
import SyncDialog from './components/SyncDialog.vue'
import TripSwitcher from './components/TripSwitcher.vue'
import { useAuth } from './composable/useAuth'
import { useCloudSession } from './composable/useCloudSession'
import MembersPanel from './components/MembersPanel.vue'
import AddExpensePanel from './components/AddExpensePanel.vue'
import ExpensesPanel from './components/ExpensesPanel.vue'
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

// 語言相關（composable）
const { language, t, toggleLanguage } = useLanguage()

const tripSource = useTrip()
const { readOnly, trip, members, expenses, renameTrip, addMember: addTripMember, removeMember, addExpense: addNewExpense, removeExpense, restoreDefaults, applyOfficialRates } = tripSource
const auth = useAuth()
const { user, status: authStatus, error: authError } = auth
const sync = useCloudSession(auth, tripSource)
const { role, people, myClaimId, banner, join, trips: cloudTrips, activeId, status: syncStatus, error: syncError, dialog: syncDialog, busy: syncBusy } = sync
const shareOpen = ref(false), peopleOpen = ref(false), deleteOpen = ref(false), deleting = ref(false)
watch(activeId, () => { shareOpen.value = peopleOpen.value = deleteOpen.value = false })
async function deleteCloudTrip() {
  deleting.value = true
  try { await sync.deleteActiveTrip(); deleteOpen.value = false } finally { deleting.value = false }
}
const displayCurrency = ref(trip.value.baseCurrency)
const ratesLoading = ref(false)
const rateStatus = ref('')
const lastCurrencyKey = 'split-bill:last-currency'
const lastCurrency = () => { const code = localStorage.getItem(lastCurrencyKey); return SUPPORTED_CURRENCIES.includes(code) ? code : trip.value.baseCurrency }
const saveLastCurrency = code => localStorage.setItem(lastCurrencyKey, code)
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
  sharedWith: [], currency: lastCurrency(),
})

// Member ids and currency choices belong to one trip/account.
watch(() => `${user.value?.uid || ''}:${activeId.value}:${trip.value.id}`, () => {
  newMember.value = ''
  newExpense.value = { amount: '', paidBy: '', description: '', sharedWith: [], currency: lastCurrency() }
  displayCurrency.value = trip.value.baseCurrency
  rateStatus.value = ''
  if (user.value && activeId.value) refreshRates(false)
})

const isDesktop = ref(false)
const activeTab = ref('members')
const canViewMine = computed(() => !!(auth.configured && user.value && activeId.value))
const visibleTabs = computed(() => tabs.filter(tab => tab.key !== 'mine' || canViewMine.value))
watch(() => [canViewMine.value, activeId.value, myClaimId.value], ([visible, id, claim], previous) => {
  if (activeTab.value === 'mine' && (!visible || (previous && (id !== previous[1] || (previous[2] && !claim))))) activeTab.value = 'members'
})
function showMembers() {
  activeTab.value = 'members'
  if (isDesktop.value) document.getElementById('desktop-members')?.scrollIntoView({ behavior: 'smooth' })
}

const totalExpenses = computed(() => getTotal(expenses.value))
const perPersonAverage = computed(() => members.value.length ? totalExpenses.value / members.value.length : 0)
const expenseBreakdown = computed(() => getOwedBreakdown(expenses.value))
const finalSettlements = computed(() => getFinalSettlements(expenses.value))

// 響應式檢測
const checkScreenSize = () => {
  isDesktop.value = window.innerWidth >= 1024
}

onMounted(() => {
  auth.start()
  checkScreenSize()
  window.addEventListener('resize', checkScreenSize)
  refreshRates(false)
})

onUnmounted(() => {
  auth.stop()
  sync.stop()
  window.removeEventListener('resize', checkScreenSize)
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
  saveLastCurrency(newExpense.value.currency)
  newExpense.value = { amount: '', paidBy: '', description: '', sharedWith: [], currency: lastCurrency() }
}


async function refreshRates(force = false) {
  if (ratesLoading.value || readOnly.value) return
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

// 恢復預設設定
const restoreDefaultSettings = () => {
  if (!readOnly.value && confirm(t('confirmRestore'))) {
    restoreDefaults()
    newMember.value = ''
    newExpense.value = { amount: '', paidBy: '', description: '', sharedWith: [], currency: trip.value.baseCurrency }
    displayCurrency.value = trip.value.baseCurrency
    rateStatus.value = ''
    refreshRates(false)
    
    alert(t('restoreSuccess'))
  }
}
</script>

<style scoped>
/* Vue 特有的樣式綁定 */
.tab-icon {
  transition: all 0.2s ease;
}
</style>
