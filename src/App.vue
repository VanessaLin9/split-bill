<template>
  <div :class="isDesktop ? 'desktop-app' : 'mobile-app'" :style="!isDesktop && viewportHeight ? { height: viewportHeight + 'px' } : undefined" class="bg-page relative overflow-hidden text-ink">
    <AccessAdmin v-if="adminOpen && isAdmin" :rows="accessRows" :loading="adminLoading" :error="adminError" :busy="adminBusy" :t="t" @close="adminOpen = false" @decide="accessAdmin.decide" @retry="accessAdmin.retry" />
    <AccessBanner v-if="user && !accessBlocked && ['none', 'pending', 'error'].includes(accessStatus)" :status="accessStatus" :busy="accessBusy" :error="accessError" :t="t" @apply="access.request" @retry="access.retry" />
    <SyncDialog :quota-message="quotaMessage" :plan="syncDialog" :busy="false" :t="t" @choose="sync.choose" />
    <ToastHost :toasts="toasts" :t="t" @dismiss="toast.dismiss" />
    <RemovedTripPage :quota-message="quotaMessage" v-if="removedTrip" :removed="removedTrip" :trips="cloudTrips.filter(trip => trip.id !== removedTrip.id)" :local-trip="tripSource.getLocalTrip().trip" :busy="syncBusy" :error="syncError" :t="t" @select="sync.selectTrip" @local="chooseLocal" @new="sync.newTrip" @home="sync.goHome" @sign-out="auth.signOut" />
    <EntryPage :quota-message="quotaMessage" v-else-if="entryPage" :mode="entryPage" :join="join" :access-status="accessStatus" :access-error="accessError" :is-admin="isAdmin" :pending-count="pendingCount" :busy="authBusy || syncBusy || accessBusy" :error="authError || syncError" :banner="banner" :t="t"
      @apply="access.request" @retry-access="access.retry" @admin="adminOpen = true" @sign-in="signIn" @sign-out="auth.signOut" @local="chooseLocal" @retry-join="sync.retryJoin" @new="sync.newTrip" @retry="sync.retry" />
    <template v-else>
    <ShareDialog v-if="shareOpen && (role === 'owner' || role === 'editor') && activeId" :open="shareOpen" :trip-id="activeId" :name="trip.name" :user="user" :role="role" :people="people" :store="sync.store" :t="t" @close="shareOpen = false" />
    <PeopleDialog v-if="peopleOpen && activeId" :open="peopleOpen" :trip-id="activeId" :name="trip.name" :people="people" :role="role" :user="user" :store="sync.store" :t="t" @close="peopleOpen = false" @leave="sync.leave" />
    <ConfirmDialog v-if="deleteOpen && role === 'owner' && activeId" :open="deleteOpen" :title="t('deleteTripTitle').replace('{name}', trip.name || t('untitled'))" :message="t('deleteTripMessage')" :confirm-label="t('deleteTripAction')" :t="t" :busy="deleting" :error="syncError" @cancel="deleteOpen = false" @confirm="deleteCloudTrip" />
    <ClearDataDialog v-if="clearDataOpen && canClearData" :name="trip.name" :t="t" @cancel="clearDataOpen = false" @confirm="clearData" />
    <!-- 桌面改整列編輯，手機仍用原本彈窗（PR #23）。 -->
    <EditExpenseDialog v-if="editingExpense && !readOnly && !isDesktop" :key="editingExpense.id" :expense="editingExpense" :trip="trip" :read-only="readOnly" :t="t" @close="editingId = ''" @save="saveExpense" />
    <DesktopLayout v-if="isDesktop" ref="desktopLayout"
      :t="t" :language="language" :is-admin="isAdmin" :pending-count="pendingCount" :can-clear-data="canClearData" :sync-busy="syncBusy"
      :auth-configured="auth.configured" :access-blocked="accessBlocked" :user="user" :auth-busy="authBusy" :auth-error="authError"
      :quota-message="quotaMessage" :cloud-user="cloudUser" :read-only="readOnly" :cloud-trips="cloudTrips" :role="role" :active-id="activeId"
      :trip="trip" :sync-status="syncStatus" :sync-dialog="syncDialog" :sync-error="syncError" :rates-loading="ratesLoading" :rate-status="rateStatus"
      :banner="banner" :members="members" :expenses="expenses" :total-label="totalLabel" :can-view-mine="canViewMine" :my-claim-id="myClaimId"
      :member-names="memberNames" :display-currency="displayCurrency" :can-claim-member="canClaimMember" :new-member="newMember" :claim-busy="claimBusy"
      :people="people" :new-expense="newExpense" :total-expenses="totalExpenses" :per-person-average="perPersonAverage" :expense-breakdown="expenseBreakdown" :final-settlements="finalSettlements"
      :save-expense="saveExpense"
      @admin="adminOpen = true" @language="toggleLanguage" @clear="requestClearData" @open-cloud="entry.openCloud" @show-login="entry.showLogin" @sign-out="auth.signOut"
      @select="sync.selectTrip" @new="sync.newTrip" @rename="renameTrip" @retry="sync.retry" @share="shareOpen = true" @people="peopleOpen = true" @delete="deleteOpen = true" @upload="sync.uploadLocal"
      @refresh="refreshRates(true)" @clear-banner="banner = ''" @update:displayCurrency="displayCurrency = $event" @show-members="showMembers"
      @update:newMember="newMember = $event" @add-member="addMember" @remove-member="handleRemoveMember" @claim="claimMember" @unclaim="unclaimMember"
      @submit="submitNewExpense" @remove-expense="removeExpense" @edit="editingId = $event" />
    <MobileLayout v-else
      :t="t" :language="language" :is-admin="isAdmin" :pending-count="pendingCount" :access-blocked="accessBlocked" :auth-configured="auth.configured"
      :user="user" :auth-busy="authBusy" :quota-message="quotaMessage" :trip="trip" :active-id="activeId" :sync-status="syncStatus" :role="role"
      :read-only="readOnly" :cloud-trips="cloudTrips" :sync-busy="syncBusy" :sync-dialog="syncDialog" :active-tab="activeTab"
      :banner="banner" :auth-error="authError" :abnormal-sync="abnormalSync" :sync-status-key="syncStatusKey" :sync-error="syncError" :members="members"
      :new-member="newMember" :claim-busy="claimBusy" :my-claim-id="myClaimId" :people="people" :rates-loading="ratesLoading" :rate-status="rateStatus"
      :new-expense="newExpense" :expenses="expenses" :member-names="memberNames" :can-view-mine="canViewMine" :display-currency="displayCurrency"
      :can-claim-member="canClaimMember" :total-expenses="totalExpenses" :per-person-average="perPersonAverage" :expense-breakdown="expenseBreakdown" :final-settlements="finalSettlements"
      :visible-tabs="visibleTabs"
      @admin="adminOpen = true" @open-cloud="entry.openCloud" @show-login="entry.showLogin" @sign-out="auth.signOut" @language="toggleLanguage"
      @select="sync.selectTrip" @new="sync.newTrip" @upload="sync.uploadLocal" @rename="renameTrip" @share="shareOpen = true" @people="peopleOpen = true" @delete="deleteOpen = true" @clear="requestClearData"
      @clear-banner="banner = ''" @retry="sync.retry" @update:newMember="newMember = $event" @add-member="addMember" @remove-member="handleRemoveMember"
      @claim="claimMember" @unclaim="unclaimMember" @refresh="refreshRates(true)" @submit="submitNewExpense" @remove-expense="removeExpense" @edit="editingId = $event"
      @update:displayCurrency="displayCurrency = $event" @show-members="showMembers" @update:activeTab="activeTab = $event" />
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
import ClearDataDialog from './components/ClearDataDialog.vue'
import SyncDialog from './components/SyncDialog.vue'
import DesktopLayout from './components/DesktopLayout.vue'
import MobileLayout from './components/MobileLayout.vue'
import { useAuth } from './composable/useAuth'
import { useCloudSession } from './composable/useCloudSession'
import EditExpenseDialog from './components/EditExpenseDialog.vue'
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
  if (updateExpense(id, patch)) { editingId.value = ''; return true }
  // 桌面整列編輯失敗時沿用既有提示文字，輸入內容留在該列（PR #22 提示條）。
  // 失敗時回傳 false，讓整列編輯留在原處，不要清掉草稿（PR #23）。
  if (isDesktop.value) toast.show(!patch?.sharedWith?.length ? 'pleaseSelectParticipants' :
    getOfficialRate(patch?.currency, trip.value) === null ? 'noRateForExpense' : 'invalidExpense')
  return false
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
    // 已出現在花費裡的成員不能刪；改提示條，不再 alert()（PR #22）。
    toast.show('memberInUse', { name: member.name }); return
  }
  const id = trip.value.id, cloudId = activeId.value, uid = user.value?.uid
  // An editor may delete another account's unused row even when clearing its claim
  // is denied. The owner/account can subsequently remove the orphaned claim doc.
  if (activeId.value && member.claimedBy) await sync.unclaimMember(member.claimedBy)
  if (trip.value.id !== id || activeId.value !== cloudId || user.value?.uid !== uid) return
  if (!removeMember(member.id)) toast.show('memberInUse', { name: member.name })
}

// 記帳草稿留在 App.vue，桌面與手機 layout 共用同一份；拉過 1024px 再回來時輸入不能消失（PR #22）。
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

// 1024px 仍是桌面／手機分界；版面內容在 DesktopLayout / MobileLayout，狀態留在這裡（PR #22）。
const isDesktop = ref(typeof window !== 'undefined' && window.innerWidth >= 1024)
const desktopLayout = ref(null)
const activeTab = ref('add')
const viewportHeight = ref(0)
// Viewers can claim themselves too; match the members panel, independent of edit access.
const canClaimMember = computed(() => !!(activeId.value && user.value && !myClaimId.value && members.value.some(member => !member.claimedBy)))
const canViewMine = computed(() => !!(auth.configured && user.value && activeId.value))
const visibleTabs = computed(() => tabs.filter(tab =>
  (tab.key !== 'mine' || canViewMine.value) && (tab.key !== 'add' || !(canViewMine.value && role.value === 'viewer'))))
watch(visibleTabs, available => {
  if (!available.some(tab => tab.key === activeTab.value)) activeTab.value = activeTab.value === 'mine' ? 'members' : 'expenses'
}, { immediate: true })
const abnormalSync = computed(() => ['loading', 'syncing', 'offline', 'error'].includes(syncStatus.value))
const syncStatusKey = computed(() => ({ loading: 'cloudLoading', syncing: 'syncing', offline: 'offline', error: 'syncError' })[syncStatus.value])
watch(() => [canViewMine.value, activeId.value, myClaimId.value], ([visible, id, claim], previous) => {
  if (activeTab.value === 'mine' && (!visible || (previous && (id !== previous[1] || (previous[2] && !claim))))) activeTab.value = 'members'
})
function showMembers() {
  activeTab.value = 'members'
  // 桌面版成員改由共用彈窗開啟，不再捲到並排面板（第 3 張才重排成員內容）（PR #23）。
  if (isDesktop.value) desktopLayout.value?.openMembers?.()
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
    // 填寫不完整改提示條，不再用 alert()；文字沿用既有中英文（PR #22）。
    toast.show(!newExpense.value.sharedWith.length ? 'pleaseSelectParticipants' :
      getOfficialRate(newExpense.value.currency, trip.value) === null ? 'noRateForExpense' : 'invalidExpense')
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

