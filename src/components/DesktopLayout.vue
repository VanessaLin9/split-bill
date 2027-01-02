<template>
  <div class="desktop-shell">
    <aside v-if="sidebarOpen" class="desktop-sidebar">
      <p class="mb-3 px-2 text-sm text-mute">{{ t('myTrips') }}</p>
      <nav class="flex-1 space-y-1 overflow-y-auto">
        <button v-for="item in tripItems" :key="item.id" type="button"
          class="flex w-full min-h-11 items-center rounded-xl px-3 text-left"
          :class="item.id === currentTripId ? 'bg-card font-semibold text-ink' : 'text-mute'"
          :aria-current="item.id === currentTripId ? 'true' : undefined"
          :title="item.name" @click="item.id !== currentTripId && $emit('select', item.id)">
          <span class="truncate">{{ item.name }}</span>
        </button>
        <button v-if="cloudUser" type="button" class="btn btn-text mt-2 w-full justify-start px-3" :disabled="syncBusy || !!quotaMessage" @click="$emit('new')">+ {{ t('newTrip') }}</button>
      </nav>
      <div class="mt-4 space-y-1 border-t border-line pt-3">
        <button v-if="canViewMine" type="button" class="btn btn-text w-full justify-start px-3" @click="mineOpen = true">{{ t('tabMine') }}</button>
        <button type="button" class="btn btn-text w-full justify-start px-3" @click="$emit('language')">{{ language === 'zh' ? 'English' : '中文' }}</button>
        <button ref="accountButton" type="button" class="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left" :aria-label="t('accountMenu')" :aria-expanded="accountOpen" @click="accountOpen = !accountOpen">
          <MemberCircle :name="accountName" />
          <span class="truncate">{{ accountName }}</span>
        </button>
        <div v-if="accountOpen" class="menu-pop relative mt-1" @keydown.esc.stop="closeMenus(true)">
          <button v-if="authConfigured && !user" type="button" @click="$emit('show-login'); closeMenus(true)">{{ t('signIn') }}</button>
          <button v-if="user" type="button" @click="$emit('sign-out'); closeMenus(true)">{{ t('signOut') }}</button>
          <button v-if="accessBlocked" type="button" @click="$emit('open-cloud'); closeMenus(true)">{{ t('accessTitle') }}</button>
          <button v-if="isAdmin" type="button" @click="$emit('admin'); closeMenus(true)">{{ t('cloudUsers') }} {{ pendingCount }}</button>
        </div>
      </div>
    </aside>
    <div class="desktop-main">
      <header class="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <button v-if="!sidebarOpen" ref="tripMenuButton" type="button" class="flex max-w-full items-center gap-2 text-left" :aria-label="t('tripMenu')" :aria-expanded="tripMenuOpen" @click="tripMenuOpen = !tripMenuOpen">
            <h1 class="truncate text-3xl font-bold text-ink">{{ trip.name || t('untitled') }}</h1>
            <span aria-hidden="true">⌄</span>
          </button>
          <h1 v-else class="truncate text-3xl font-bold text-ink" :title="trip.name || t('untitled')">{{ trip.name || t('untitled') }}</h1>
          <p class="mt-1 text-sm text-mute">
            {{ t('expenseCountTotal').replace('{count}', String(expenses.length)).replace('{total}', totalLabel) }}
            · {{ t(statusKeys[syncStatus] || 'syncLocal') }}
            <span v-if="role"> · {{ t(role) }}</span>
          </p>
          <button v-if="!sidebarOpen && cloudUser" type="button" class="btn btn-text mt-1 px-0" :disabled="syncBusy || !!quotaMessage" @click="$emit('new')">+ {{ t('newTrip') }}</button>
          <div v-if="!sidebarOpen && tripMenuOpen" class="menu-pop relative mt-2" @keydown.esc.stop="closeMenus(true)">
            <button v-for="item in tripItems" :key="item.id" type="button" @click="pickTrip(item.id)">{{ item.name }}</button>
            <button v-if="cloudUser" type="button" :disabled="syncBusy || !!quotaMessage" @click="$emit('new'); closeMenus(true)">+ {{ t('newTrip') }}</button>
            <button v-if="canViewMine" type="button" @click="mineOpen = true; closeMenus(true)">{{ t('tabMine') }}</button>
            <button type="button" @click="$emit('language'); closeMenus(true)">{{ language === 'zh' ? 'English' : '中文' }}</button>
            <button v-if="authConfigured && !user" type="button" @click="$emit('show-login'); closeMenus(true)">{{ t('signIn') }}</button>
            <button v-if="user" type="button" @click="$emit('sign-out'); closeMenus(true)">{{ t('signOut') }}</button>
            <button v-if="accessBlocked" type="button" @click="$emit('open-cloud'); closeMenus(true)">{{ t('accessTitle') }}</button>
            <button v-if="isAdmin" type="button" @click="$emit('admin'); closeMenus(true)">{{ t('cloudUsers') }} {{ pendingCount }}</button>
          </div>
        </div>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <div class="flex items-center">
            <span v-for="member in members.slice(0, 4)" :key="member.id" class="-ml-1 first:ml-0" :title="member.name">
              <MemberCircle :name="member.name" />
            </span>
            <span v-if="members.length > 4" class="ml-1 text-sm text-mute">+{{ members.length - 4 }}</span>
          </div>
          <button type="button" class="btn btn-secondary" @click="membersOpen = true">{{ t('manageMembers') }}</button>
          <button v-if="activeId && (role === 'owner' || role === 'editor')" type="button" class="btn btn-primary" :disabled="syncBusy" @click="$emit('share')">{{ t('shareTrip') }}</button>
          <div class="relative">
            <button ref="settingsButton" type="button" class="btn btn-secondary min-w-11 px-3" :aria-label="t('tripSettings')" :aria-expanded="settingsOpen" @click="settingsOpen = !settingsOpen">⋯</button>
            <div v-if="settingsOpen" class="menu-pop right-0 top-full mt-1" role="menu" @keydown.esc.stop="closeMenus(true)">
              <button v-if="canRename" type="button" role="menuitem" @click="openRename">{{ t('renameTrip') }}</button>
              <button v-if="activeId" type="button" role="menuitem" @click="settingsOpen = false; $emit('people')">{{ t('accountMembers') }}</button>
              <button v-if="cloudUser" type="button" role="menuitem" :disabled="syncBusy" @click="settingsOpen = false; $emit('upload')">{{ t('uploadLocal') }}</button>
              <button v-if="canClearData" type="button" role="menuitem" class="is-danger" :disabled="syncBusy" @click="settingsOpen = false; $emit('clear')">{{ t('clearAllData') }}</button>
              <button v-if="activeId && role === 'owner'" type="button" role="menuitem" class="is-danger" :disabled="syncBusy" @click="settingsOpen = false; $emit('delete')">{{ t('deleteTrip') }}</button>
            </div>
          </div>
        </div>
      </header>

      <p v-if="quotaMessage" role="status" class="mb-3 text-danger">{{ quotaMessage }}</p>
      <p v-if="banner" role="alert" class="mb-3 text-danger">{{ t(banner) }} <button class="btn btn-text" @click="$emit('clear-banner')">{{ t('close') }}</button></p>
      <div v-if="syncStatus === 'error'" class="sync-banner" role="alert">
        <p class="text-danger">{{ t('syncError') }} · {{ t('syncErrorDetail') }}<span v-if="syncError"> ({{ syncError }})</span></p>
        <button type="button" class="btn btn-secondary" @click="$emit('retry')">{{ t('retrySync') }}</button>
      </div>
      <p v-if="readOnly" class="readonly-banner">{{ t('readOnly') }}</p>
      <p v-if="authError" role="alert" class="mb-3 text-danger">{{ t('authError') }} ({{ authError }})</p>

      <section class="mb-6">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold text-ink">{{ t('finalSettlement') }}</h2>
          <AppSelect :aria-label="t('displayCurrency')" :model-value="effectiveDisplayCurrency" :options="currencyOptions(t, trip, { disableUnavailable: true })" @update:model-value="$emit('update:displayCurrency', $event)" />
        </div>
        <p v-if="!settlements.length" class="text-sm text-mute">{{ t('noSettlementsNeeded') }}</p>
        <div v-else class="grid gap-3 md:grid-cols-3">
          <Ticket v-for="item in visibleSettlements" :key="item.key" :title="item.title" :subtitle="item.subtitle" :amount="item.amount" />
        </div>
        <button v-if="settlements.length > 3" type="button" class="btn btn-text mt-2" @click="showAllSettlements = !showAllSettlements">
          {{ showAllSettlements ? t('hideSettlements') : t('showAllSettlements').replace('{count}', String(settlements.length)) }}
        </button>
      </section>

      <DesktopLedger ref="ledger" :read-only="readOnly" :members="members" :expenses="expenses" :new-expense="newExpense" :trip="trip" :t="t"
        :member-names="memberNames" :display-currency="effectiveDisplayCurrency" :expense-breakdown="expenseBreakdown" :invalid="invalid"
        :save-expense="saveExpense"
        @update:amount="val => (newExpense.amount = val)" @update:currency="val => (newExpense.currency = val)"
        @update:paidBy="val => (newExpense.paidBy = val)" @update:description="val => (newExpense.description = val)"
        @toggle-participant="toggleParticipant" @toggle-all="toggleAll" @submit="submit" @remove-expense="$emit('remove-expense', $event)" />

      <OfficialRates compact :read-only="readOnly" :trip="trip" :t="t" :loading="ratesLoading" :status="rateStatus" @refresh="$emit('refresh')" />
    </div>

    <MenuDialog v-if="membersOpen" :title="t('memberManagement')" :t="t" contained @close="membersOpen = false">
      <div id="desktop-members" class="dialog-scroll">
        <MembersPanel :read-only="readOnly" :key="activeId || 'local'" :cloud-trip="!!activeId" :user="user" :role="role" :people="people"
          :my-claim-id="myClaimId" :claim-busy="claimBusy" @claim="$emit('claim', $event)" @unclaim="$emit('unclaim', $event)"
          :members="members" :newMember="newMember" :t="t" @update:newMember="$emit('update:newMember', $event)"
          @add-member="$emit('add-member')" @remove-member="$emit('remove-member', $event)" />
      </div>
    </MenuDialog>
    <MenuDialog v-if="mineOpen" :title="t('tabMine')" :t="t" contained wide @close="mineOpen = false">
      <div class="dialog-scroll">
        <MyAccountPanel :members="members" :expenses="expenses" :my-claim-id="myClaimId" :member-names="memberNames"
          :trip="trip" :display-currency="displayCurrency" @update:displayCurrency="$emit('update:displayCurrency', $event)"
          :can-claim-member="canClaimMember" :t="t" @members="openMembersFromMine" />
      </div>
    </MenuDialog>
    <MenuDialog v-if="renameOpen" :title="t('renameTrip')" :t="t" @close="renameOpen = false">
      <form class="space-y-3" @submit.prevent="confirmRename">
        <label class="block text-sm text-ink">{{ t('tripName') }}
          <input v-model="renameDraft" class="field mt-2" :aria-label="t('tripName')" />
        </label>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-secondary" @click="renameOpen = false">{{ t('cancel') }}</button>
          <button type="submit" class="btn btn-primary">{{ t('confirm') }}</button>
        </div>
      </form>
    </MenuDialog>
  </div>
</template>
<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import AppSelect from './AppSelect.vue'
import MemberCircle from './MemberCircle.vue'
import Ticket from './Ticket.vue'
import OfficialRates from './OfficialRates.vue'
import MembersPanel from './MembersPanel.vue'
import MyAccountPanel from './MyAccountPanel.vue'
import MenuDialog from './MenuDialog.vue'
import DesktopLedger from './DesktopLedger.vue'
import { formatMoney, toDisplay } from '../lib/money'
import { currencyOptions } from '../lib/selectOptions'
import { settlementItems } from '../lib/ledger'

const props = defineProps({
  t: Function, language: String, isAdmin: Boolean, pendingCount: Number, canClearData: Boolean, syncBusy: Boolean,
  authConfigured: Boolean, accessBlocked: Boolean, user: Object, authBusy: Boolean, authError: String,
  quotaMessage: String, cloudUser: { type: [Boolean, Object], default: null }, readOnly: Boolean, cloudTrips: Array, role: String, activeId: String,
  trip: Object, syncStatus: String, syncDialog: Object, syncError: String, ratesLoading: Boolean, rateStatus: String,
  banner: String, members: Array, expenses: Array, totalLabel: String, canViewMine: Boolean, myClaimId: String,
  memberNames: Object, displayCurrency: String, canClaimMember: Boolean, newMember: String, claimBusy: Boolean,
  people: Array, newExpense: Object, totalExpenses: Number, perPersonAverage: Number, expenseBreakdown: Object, finalSettlements: Object,
  saveExpense: Function,
})
const emit = defineEmits(['admin', 'language', 'clear', 'open-cloud', 'show-login', 'sign-out', 'select', 'new', 'rename', 'retry', 'share', 'people', 'delete', 'upload', 'refresh', 'clear-banner', 'update:displayCurrency', 'show-members', 'update:newMember', 'add-member', 'remove-member', 'claim', 'unclaim', 'submit', 'remove-expense', 'edit'])
// 1024 仍是桌面；1180 以下把左側清單收進標題旁選單，新增旅程、語言、帳號仍要找得到（PR #23）。
const sidebarOpen = ref(typeof window !== 'undefined' ? window.innerWidth >= 1180 : true)
const tripMenuOpen = ref(false), settingsOpen = ref(false), accountOpen = ref(false)
const tripMenuButton = ref(null), settingsButton = ref(null), accountButton = ref(null)
const membersOpen = ref(false), mineOpen = ref(false), renameOpen = ref(false), renameDraft = ref('')
const showAllSettlements = ref(false), invalid = ref(false), ledger = ref(null)
const statusKeys = { offline: 'offline', local: 'syncLocal', loading: 'cloudLoading', syncing: 'syncing', synced: 'synced', error: 'syncError' }
const currentTripId = computed(() => props.activeId || 'local')
const tripItems = computed(() => {
  if (props.cloudUser && props.cloudTrips?.length) return props.cloudTrips.map(item => ({ id: item.id, name: item.name || props.t('untitled') }))
  return [{ id: currentTripId.value, name: props.trip.name || props.t('untitled') }]
})
const accountName = computed(() => props.user?.displayName || props.user?.email || props.t('localTrip'))
const canRename = computed(() => !props.readOnly && (!props.activeId || ['owner', 'editor'].includes(props.role)))
const effectiveDisplayCurrency = computed(() => toDisplay(0, props.displayCurrency, props.trip) === null ? props.trip.baseCurrency : props.displayCurrency)
const money = amount => formatMoney(toDisplay(amount, effectiveDisplayCurrency.value, props.trip), effectiveDisplayCurrency.value)
const settlements = computed(() => settlementItems(props.finalSettlements, props.memberNames, props.t, money))
const visibleSettlements = computed(() => showAllSettlements.value ? settlements.value : settlements.value.slice(0, 3))

function checkWidth() { sidebarOpen.value = window.innerWidth >= 1180 }
function pickTrip(id) { closeMenus(true); if (id !== currentTripId.value) emit('select', id) }
function closeMenus(restore = false) {
  const trip = tripMenuOpen.value, account = accountOpen.value, settings = settingsOpen.value
  tripMenuOpen.value = accountOpen.value = settingsOpen.value = false
  // 關掉選單後把焦點還給原按鈕，鍵盤才不會停在已消失的項目上（PR #23）。
  if (!restore) return
  nextTick(() => {
    if (trip) tripMenuButton.value?.focus?.()
    else if (account) accountButton.value?.focus?.()
    else if (settings) settingsButton.value?.focus?.()
  })
}
function menuContains(target) {
  return !!(target?.closest?.('.menu-pop') || tripMenuButton.value?.contains?.(target)
    || accountButton.value?.contains?.(target) || settingsButton.value?.contains?.(target))
}
function onMenuPointer(event) {
  if (!(tripMenuOpen.value || accountOpen.value || settingsOpen.value)) return
  if (!menuContains(event.target)) closeMenus(true)
}
function onMenuKey(event) {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
  if (tripMenuOpen.value || accountOpen.value || settingsOpen.value) {
    event.preventDefault()
    closeMenus(true)
  }
}
function toggleParticipant(member) {
  const idx = props.newExpense.sharedWith.indexOf(member)
  if (idx === -1) props.newExpense.sharedWith.push(member)
  else props.newExpense.sharedWith.splice(idx, 1)
}
function toggleAll() {
  if (props.readOnly) return
  props.newExpense.sharedWith.splice(0, props.newExpense.sharedWith.length, ...(
    props.members.every(member => props.newExpense.sharedWith.includes(member.id)) ? [] : props.members.map(member => member.id)
  ))
}
function submit() {
  invalid.value = true
  emit('submit')
}
function openRename() { closeMenus(false); renameDraft.value = props.trip.name || ''; renameOpen.value = true }
function confirmRename() { emit('rename', renameDraft.value); renameOpen.value = false }
function openMembersFromMine() { mineOpen.value = false; membersOpen.value = true }
watch(() => props.expenses.length, () => { invalid.value = false })
watch(() => [props.members, props.newExpense.paidBy], () => {
  if (!props.newExpense.paidBy && props.members[0]) props.newExpense.paidBy = props.members[0].id
}, { immediate: true })
watch(() => props.activeId, () => { membersOpen.value = mineOpen.value = renameOpen.value = settingsOpen.value = tripMenuOpen.value = false })
onMounted(() => {
  window.addEventListener('resize', checkWidth)
  globalThis.document?.addEventListener?.('pointerdown', onMenuPointer)
  globalThis.document?.addEventListener?.('keydown', onMenuKey)
})
onUnmounted(() => {
  window.removeEventListener('resize', checkWidth)
  globalThis.document?.removeEventListener?.('pointerdown', onMenuPointer)
  globalThis.document?.removeEventListener?.('keydown', onMenuKey)
})
defineExpose({ openMembers: () => { membersOpen.value = true } })
</script>
