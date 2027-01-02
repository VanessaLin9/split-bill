<template>
  <section>
    <div class="mb-3 flex items-center justify-between gap-3">
      <h2 class="text-lg font-semibold text-ink">{{ t('ledger') }}</h2>
      <button v-if="!readOnly" type="button" class="btn btn-text text-sm" @click="toggleAll">
        {{ t(allOn ? 'clearAllParticipants' : 'selectAllParticipants') }}
      </button>
    </div>
    <p v-if="!readOnly && rate === null" role="alert" class="mb-3 text-sm text-danger">{{ t('noRateForExpense') }}</p>
    <div class="ledger-card">
      <div class="ledger-scroll">
        <table class="ledger-table">
          <thead>
            <tr>
              <th class="col-item">{{ t('itemColumn') }}</th>
              <th class="col-payer">{{ t('paidBy') }}</th>
              <th class="col-amount">{{ t('amount') }}</th>
              <th v-for="member in members" :key="member.id" class="col-member">
                <span class="ledger-name mx-auto" :title="member.name">{{ member.name }}</span>
              </th>
              <th class="col-actions"><span class="sr-only">{{ t('moreActions') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!readOnly" class="is-draft">
              <td class="col-item">
                <input :aria-label="t('description')" :value="newExpense.description" :placeholder="t('addExpensePlaceholder')"
                  class="field" :class="{ 'field-error': invalid && !newExpense.description }"
                  @input="$emit('update:description', $event.target.value)" @keydown.enter="onDraftEnter" />
              </td>
              <td class="col-payer">
                <AppSelect class="app-select-inline" :aria-label="t('payer')" :model-value="payerId"
                  :options="payerOptions(members)" @update:model-value="$emit('update:paidBy', $event)" />
              </td>
              <td class="col-amount">
                <div class="flex items-center gap-1">
                  <AppSelect class="app-select-inline" :aria-label="t('currency')" :model-value="newExpense.currency"
                    :options="currencyOptions(t)" @update:model-value="$emit('update:currency', $event)" />
                  <input :aria-label="t('amount')" :value="newExpense.amount" inputmode="decimal" type="number"
                    :step="CURRENCIES[newExpense.currency] === 0 ? 1 : 0.01" min="0" placeholder="0"
                    class="field w-20 text-right font-semibold" :class="{ 'field-error': invalid && !validAmount(newExpense) }"
                    @input="$emit('update:amount', $event.target.value)" @keydown.enter="onDraftEnter" />
                </div>
              </td>
              <td v-for="member in members" :key="member.id" class="col-member">
                <button type="button" class="inline-flex" :aria-pressed="newExpense.sharedWith.includes(member.id)"
                  :aria-label="member.name" :title="member.name" @click="$emit('toggle-participant', member.id)">
                  <MemberCircle :name="member.name" :selected="newExpense.sharedWith.includes(member.id)"
                    :amount="preview[member.id] != null ? formatShare(preview[member.id], newExpense.currency) : ''" />
                </button>
              </td>
              <td class="col-actions">
                <button type="button" class="btn btn-primary px-3" :disabled="rate === null" @click="$emit('submit')">{{ t('addShort') }}</button>
              </td>
            </tr>
            <tr v-if="!expenses.length">
              <td :colspan="4 + members.length" class="px-4 py-10 text-center">
                <p class="font-semibold text-ink">{{ t('noExpenses') }}</p>
                <p class="mt-1 text-sm text-mute">{{ t('emptyLedgerHint') }}</p>
              </td>
            </tr>
            <tr v-for="expense in expenses" :key="expense.id" :class="{ 'is-editing': editingId === expense.id }"
              @keydown="editingId === expense.id && onEditRowKey($event)">
              <template v-if="editingId === expense.id">
                <td class="col-item">
                  <input :aria-label="t('description')" :value="draft.description" class="field"
                    @input="draft.description = $event.target.value" @keydown.enter="onEditEnter" />
                </td>
                <td class="col-payer">
                  <AppSelect class="app-select-inline" :aria-label="t('payer')" v-model="draft.paidBy" :options="payerOptions(members)" />
                </td>
                <td class="col-amount">
                  <div class="flex items-center gap-1">
                    <AppSelect class="app-select-inline" :aria-label="t('currency')" v-model="draft.currency" :options="currencyOptions(t)" />
                    <input :aria-label="t('amount')" :value="draft.amount" inputmode="decimal" type="number"
                      :step="CURRENCIES[draft.currency] === 0 ? 1 : 0.01" min="0"
                      class="field w-20 text-right font-semibold" :class="{ 'field-error': !validAmount(draft) }"
                      @input="draft.amount = $event.target.value" @keydown.enter="onEditEnter" />
                  </div>
                </td>
                <td v-for="member in members" :key="member.id" class="col-member">
                  <button type="button" class="inline-flex" :aria-pressed="draft.sharedWith.includes(member.id)"
                    :aria-label="member.name" :title="member.name" @click="toggleDraft(member.id)" @keydown.esc="onEditEsc">
                    <MemberCircle :name="member.name" :selected="draft.sharedWith.includes(member.id)"
                      :amount="editPreview[member.id] != null ? formatShare(editPreview[member.id], draft.currency) : ''" />
                  </button>
                </td>
                <td class="col-actions">
                  <div class="flex items-center justify-end gap-1">
                    <button type="button" class="btn btn-primary px-3" @click="saveEdit">{{ t('saveExpense') }}</button>
                    <button type="button" class="dialog-close" :aria-label="t('cancelEdit')" @click="cancelEdit">×</button>
                  </div>
                </td>
              </template>
              <template v-else>
                <td class="col-item">
                  <div class="font-medium text-ink break-words">{{ expense.description || t('untitled') }}</div>
                </td>
                <td class="col-payer"><span class="ledger-name" :title="memberNames[expense.paidBy] || expense.paidBy">{{ memberNames[expense.paidBy] || expense.paidBy }}</span></td>
                <td class="col-amount">
                  <div class="font-semibold text-ink">{{ formatMoney(expense.amount, expense.currency) }}</div>
                  <div v-if="expense.currency !== 'TWD'" class="text-xs text-mute">{{ approximateTwd(expense) }}</div>
                </td>
                <td v-for="member in members" :key="member.id" class="col-member text-ink">
                  {{ shareLabel(expense, member.id) }}
                </td>
                <td class="col-actions">
                  <div v-if="!readOnly" class="relative inline-flex">
                    <button type="button" class="btn btn-text min-w-11 px-2" :aria-label="t('moreActions')"
                      :aria-expanded="menuId === expense.id" :ref="el => setMenuButton(expense.id, el)"
                      @click="toggleMenu(expense.id)" @keydown.esc="closeMenu(expense.id)">⋯</button>
                    <Teleport to="body">
                      <div v-if="menuId === expense.id" :ref="el => { if (el) menuPanel = el }" class="menu-pop menu-pop-fixed" :style="menuStyle"
                        role="menu" @keydown.esc.stop="closeMenu(expense.id)">
                        <button type="button" role="menuitem" @click="startEdit(expense)">{{ t('editExpense') }}</button>
                        <button type="button" role="menuitem" class="is-danger" @click="remove(expense.id)">{{ t('removeExpense') }}</button>
                      </div>
                    </Teleport>
                  </div>
                </td>
              </template>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td class="col-item text-mute">{{ t('paidTotal') }} ({{ displayCurrency }})</td>
              <td class="col-payer"></td>
              <td class="col-amount"></td>
              <td v-for="(member, index) in members" :key="member.id" class="col-member">{{ formatShare(paidDisplay[index], displayCurrency) }}</td>
              <td class="col-actions"></td>
            </tr>
            <tr>
              <td class="col-item text-mute">{{ t('owedTotal') }} ({{ displayCurrency }})</td>
              <td class="col-payer"></td>
              <td class="col-amount"></td>
              <td v-for="(member, index) in members" :key="member.id" class="col-member">{{ formatShare(owedDisplay[index], displayCurrency) }}</td>
              <td class="col-actions"></td>
            </tr>
            <tr>
              <td class="col-item font-semibold">{{ t('resultTotal') }} ({{ displayCurrency }})</td>
              <td class="col-payer"></td>
              <td class="col-amount"></td>
              <td v-for="(member, index) in members" :key="member.id" class="col-member">
                <div class="text-xs text-mute">{{ resultLabel(resultDisplay[index]) }}</div>
                <div class="font-semibold">{{ formatShare(Math.abs(resultDisplay[index]), displayCurrency) }}</div>
              </td>
              <td class="col-actions"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  </section>
</template>
<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import AppSelect from './AppSelect.vue'
import MemberCircle from './MemberCircle.vue'
import { CURRENCIES } from '../config/currencies'
import { formatMoney, toDisplay } from '../lib/money'
import { getOfficialRate } from '../lib/fx'
import { validAmount } from '../lib/expense'
import { currencyOptions, payerOptions } from '../lib/selectOptions'
import { allSelected, displayMemberAmounts, formatShare, memberShare, paidByMember, previewShares } from '../lib/ledger'

const props = defineProps({
  readOnly: Boolean, members: Array, expenses: Array, newExpense: Object, trip: Object, t: Function,
  memberNames: Object, displayCurrency: String, expenseBreakdown: Object, invalid: Boolean, saveExpense: Function,
})
const emit = defineEmits(['update:amount', 'update:paidBy', 'update:description', 'update:currency', 'toggle-participant', 'toggle-all', 'submit', 'remove-expense'])
const editingId = ref(''), menuId = ref(''), menuButtons = {}, menuStyle = ref({})
let menuPanel = null
const draft = reactive({ description: '', paidBy: '', sharedWith: [], currency: 'TWD', amount: '' })
const payerId = computed(() => props.newExpense.paidBy || props.members[0]?.id || '')
const rate = computed(() => getOfficialRate(props.newExpense.currency, props.trip))
const preview = computed(() => previewShares(props.newExpense.amount, props.newExpense.currency, props.newExpense.sharedWith))
const editPreview = computed(() => previewShares(draft.amount, draft.currency, draft.sharedWith))
const editingShared = computed(() => editingId.value ? draft.sharedWith : props.newExpense.sharedWith)
const allOn = computed(() => allSelected(props.members, editingShared.value))
const paidDisplay = computed(() => displayMemberAmounts(props.members, paidByMember(props.expenses), props.displayCurrency, props.trip))
const owedDisplay = computed(() => displayMemberAmounts(props.members, props.expenseBreakdown || {}, props.displayCurrency, props.trip))
const resultDisplay = computed(() => paidDisplay.value.map((paid, index) => paid - owedDisplay.value[index]))

watch(() => props.expenses.map(expense => expense.id).join(','), () => {
  if (editingId.value && !props.expenses.some(expense => expense.id === editingId.value)) cancelEdit(false)
})
watch(() => props.readOnly, value => { if (value) { cancelEdit(false); menuId.value = '' } })
watch(menuId, id => { if (id) nextTick(positionMenu) })

function isComposingKey(event) { return !!(event?.isComposing || event?.keyCode === 229) }
function onDraftEnter(event) {
  // 注音選字的 Enter 還在組字，不能當成送出（PR #23）。
  if (isComposingKey(event)) return
  event.preventDefault()
  emit('submit')
}
function onEditEnter(event) {
  if (isComposingKey(event)) return
  event.preventDefault()
  saveEdit()
}
function onEditEsc(event) {
  if (isComposingKey(event)) return
  event.preventDefault()
  cancelEdit()
}
function onEditRowKey(event) {
  if (event.key !== 'Escape') return
  onEditEsc(event)
}
function setMenuButton(id, el) { if (el) menuButtons[id] = el }
function toggleMenu(id) { menuId.value = menuId.value === id ? '' : id }
function closeMenu(id) { menuId.value = ''; nextTick(() => menuButtons[id]?.focus?.()) }
function positionMenu() {
  const rect = menuButtons[menuId.value]?.getBoundingClientRect?.()
  if (!rect) return
  const viewport = window.visualViewport
  const top = viewport?.offsetTop || 0, left = viewport?.offsetLeft || 0
  const height = viewport?.height || window.innerHeight, width = viewport?.width || window.innerWidth
  const panel = menuPanel
  const menuWidth = panel?.offsetWidth || 192, menuHeight = panel?.offsetHeight || 96
  const below = Math.max(0, top + height - rect.bottom - 12), above = Math.max(0, rect.top - top - 12)
  const up = below < menuHeight && above > below
  menuStyle.value = {
    left: `${Math.max(left + 12, Math.min(rect.right - menuWidth, left + width - menuWidth - 12))}px`,
    top: up ? undefined : `${rect.bottom + 4}px`,
    bottom: up ? `${window.innerHeight - rect.top + 4}px` : undefined,
  }
}
function shareLabel(expense, memberId) {
  const share = memberShare(expense, memberId)
  return share === null ? props.t('noShare') : formatShare(share, expense.currency)
}
function approximateTwd(expense) {
  const amount = toDisplay(expense.amountInBase, 'TWD', props.trip)
  return amount === null ? props.t('approximateTwdUnavailable') : props.t('approximateAmount').replace('{amount}', formatMoney(amount, 'TWD'))
}
function resultLabel(amount) {
  if (Math.abs(amount) < 1e-9) return props.t('settledShort')
  return amount > 0 ? props.t('receiveShort') : props.t('payShort')
}
// 全選在編輯中作用於該列草稿，否則作用於第一列新增（PR #23）。
function toggleAll() {
  if (props.readOnly) return
  if (editingId.value) {
    draft.sharedWith = allOn.value ? [] : props.members.map(member => member.id)
    return
  }
  emit('toggle-all')
}
function startEdit(expense) {
  menuId.value = ''
  editingId.value = expense.id
  Object.assign(draft, { description: expense.description || '', paidBy: expense.paidBy, sharedWith: [...expense.sharedWith], currency: expense.currency, amount: expense.amount })
  nextTick(() => globalThis.document?.querySelector?.('.is-editing input')?.focus?.())
}
function toggleDraft(id) {
  draft.sharedWith = draft.sharedWith.includes(id) ? draft.sharedWith.filter(member => member !== id) : [...draft.sharedWith, id]
}
function saveEdit() {
  const ok = props.saveExpense?.(editingId.value, { description: draft.description, paidBy: draft.paidBy, sharedWith: [...draft.sharedWith], currency: draft.currency, amount: draft.amount })
  if (ok) cancelEdit(true)
}
function cancelEdit(restoreFocus = true) {
  const id = editingId.value
  editingId.value = ''
  // 結束編輯後焦點回到該列「⋯」，鍵盤操作才不會掉到頁面其他地方（PR #23）。
  if (restoreFocus && id) nextTick(() => menuButtons[id]?.focus?.())
}
function finishEdit() { cancelEdit(true) }
function remove(id) { menuId.value = ''; emit('remove-expense', id) }
function outside(event) {
  if (!menuId.value) return
  if (!event.target?.closest?.('.menu-pop') && !event.target?.closest?.('[aria-label="' + props.t('moreActions') + '"]')) menuId.value = ''
}
onMounted(() => {
  globalThis.document?.addEventListener?.('pointerdown', outside)
  globalThis.window?.addEventListener?.('resize', positionMenu)
  globalThis.window?.addEventListener?.('scroll', positionMenu, true)
  globalThis.window?.visualViewport?.addEventListener('resize', positionMenu)
  globalThis.window?.visualViewport?.addEventListener('scroll', positionMenu)
})
onUnmounted(() => {
  globalThis.document?.removeEventListener?.('pointerdown', outside)
  globalThis.window?.removeEventListener?.('resize', positionMenu)
  globalThis.window?.removeEventListener?.('scroll', positionMenu, true)
  globalThis.window?.visualViewport?.removeEventListener('resize', positionMenu)
  globalThis.window?.visualViewport?.removeEventListener('scroll', positionMenu)
})
defineExpose({ finishEdit, editingId })
</script>
