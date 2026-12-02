import { ref, computed } from 'vue'
import { SUPPORTED_CURRENCIES } from '../config/currencies'
import { editedExpense, officialSnapshot, validExpense } from '../lib/expense'
import { defaultTrip, loadTrip, makeId, saveTrip } from '../lib/storage'

const data = ref(loadTrip())
const members = computed(() => data.value.trip.members)
const expenses = computed(() => data.value.trip.expenses)
const trip = computed(() => data.value.trip)
const readOnly = ref(false)
let cloudWriter = null
let localData = null
const clone = value => JSON.parse(JSON.stringify(value))
const valid = value => Number.isFinite(value) && value > 0
function persist() {
  data.value.trip.updatedAt = new Date().toISOString()
  if (cloudWriter) cloudWriter(clone(data.value))
  else saveTrip(data.value)
}
export function useTrip() {
  function addMember(name) {
    if (readOnly.value) return false
    const clean = name.trim()
    if (!clean || members.value.some(member => member.name === clean)) return false
    const order = Math.max(-1, ...members.value.map((member, i) => Number.isFinite(member.order) ? member.order : i)) + 1
    members.value.push({ id: makeId(), name: clean, ...(cloudWriter ? { order } : {}) }); persist(); return true
  }
  function removeMember(id) {
    if (readOnly.value) return false
    if (expenses.value.some(e => e.paidBy === id || e.sharedWith.includes(id))) return false
    const index = members.value.findIndex(member => member.id === id)
    if (index < 0) return false
    members.value.splice(index, 1); persist(); return true
  }
  function addExpense({ amount, paidBy, description, sharedWith, currency }) {
    if (readOnly.value) return false
    const draft = { amount, paidBy, description, sharedWith, currency }
    if (!validExpense(draft, trip.value)) return false
    const snapshot = officialSnapshot(amount, currency, trip.value)
    if (!snapshot) return false
    expenses.value.push({ id: makeId(), amount: Number(amount), currency, ...snapshot, paidBy,
      sharedWith: [...new Set(sharedWith)], description: description || '', createdAt: new Date().toISOString() })
    persist(); return true
  }
  function updateExpense(id, patch) {
    if (readOnly.value || !patch || typeof patch !== 'object') return false
    const index = expenses.value.findIndex(expense => expense.id === id)
    if (index < 0) return false
    const next = editedExpense(expenses.value[index], patch, trip.value)
    if (!next) return false
    expenses.value[index] = next
    persist(); return true
  }
  function removeExpense(id) {
    if (readOnly.value) return false
    const index = expenses.value.findIndex(expense => expense.id === id)
    if (index < 0) return
    expenses.value.splice(index, 1); persist()
  }
  function applyOfficialRates(result) {
    if (readOnly.value) return false
    let changed = false
    for (const code of SUPPORTED_CURRENCIES) {
      if (code === trip.value.baseCurrency || !valid(result.rates[code])) continue
      trip.value.fxRates[code] = { rate: result.rates[code], source: 'official',
        updatedAt: result.fetchedAt, officialDate: result.date }
      changed = true
    }
    if (changed) persist()
    return changed
  }
  function restoreDefaults() {
    if (readOnly.value) return false
    const fresh = defaultTrip()
    if (cloudWriter) fresh.trip.id = trip.value.id
    data.value = fresh
    if (cloudWriter) persist()
    else saveTrip(data.value)
  }
  function renameTrip(name) { if (readOnly.value) return false; trip.value.name = name.trim(); persist() }
  function setCloudTrip(value, writer) {
    if (!localData) localData = data.value
    data.value = clone(value)
    cloudWriter = writer
  }
  function endCloudSession() {
    if (localData) data.value = localData
    localData = null
    cloudWriter = null
    readOnly.value = false
  }
  function getLocalTrip() { return clone(localData || data.value) }
  return { readOnly, setReadOnly: value => { readOnly.value = value }, data, trip, members, expenses, addMember, removeMember, addExpense, updateExpense, removeExpense,
    applyOfficialRates, restoreDefaults, renameTrip, setCloudTrip, endCloudSession, getLocalTrip }
}
