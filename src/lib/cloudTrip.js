import { sanitizeV3 } from './storage'

export function stripUndefined(value) {
  if (Array.isArray(value)) return value.filter(item => item !== undefined).map(stripUndefined)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined).map(([key, item]) => [key, stripUndefined(item)]))
  return value
}
export function sameValue(a, b) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
}
function sanitizeCloud(data) {
  const members = data.trip.members || [], expenses = data.trip.expenses || []
  const missing = [...new Set(expenses.flatMap(e => [e.paidBy, ...(e.sharedWith || [])]))]
    .filter(id => id && !members.some(m => m.id === id)).map(id => ({ id, name: id }))
  const clean = sanitizeV3({ ...data, trip: { ...data.trip, members: [...members, ...missing] } })
  clean.trip.members = clean.trip.members.filter(m => !missing.some(row => row.id === m.id))
  return clean
}
export function roleOf(trip, uid) {
  return trip.ownerUid === uid ? 'owner' : trip.roles?.[uid] === 'editor' ? 'editor' : 'viewer'
}
export const tripFields = ['name', 'baseCurrency', 'currencies', 'fxRates', 'updatedAt', 'schemaVersion', 'createdAt']
export function tripToCloud(data, uid) {
  const { id, members, expenses, ...trip } = stripUndefined(sanitizeCloud(data).trip)
  const fields = Object.fromEntries(tripFields.filter(key => key in trip).map(key => [key, trip[key]]))
  return { id, trip: { ...fields, schemaVersion: 3, ownerUid: uid, memberUids: [uid], roles: {} },
    members: members.map(({ id, claimedBy, ...member }, index) => ({ id, data: { ...member, order: Number.isFinite(member.order) ? member.order : index } })),
    expenses: expenses.map(({ id, ...expense }) => ({ id, data: expense })),
  }
}
export function cloudToTrip({ id, trip, members = [], expenses = [] }) {
  const { ownerUid, memberUids, roles, schemaVersion, memberOrder = [], expenseOrder = [], ...fields } = trip
  const rows = values => values.map(row => ({ ...row.data, id: row.id }))
  const rank = (ids, id) => { const n = ids.indexOf(id); return n < 0 ? Infinity : n }
  const orderedMembers = rows(members).map(member => ({ ...member,
    order: Number.isFinite(member.order) ? member.order : rank(memberOrder, member.id),
  })).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    .map((member, index) => ({ ...member, order: Number.isFinite(member.order) ? member.order : index }))
  const orderedExpenses = rows(expenses).sort((a, b) => {
    if (expenseOrder.length) {
      const diff = rank(expenseOrder, a.id) - rank(expenseOrder, b.id)
      if (diff) return diff
    }
    return String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id)
  })
  // Keep expenses visible even when concurrent member deletion leaves a reference.
  return sanitizeCloud({ schemaVersion: 3, trip: { ...fields, id, members: orderedMembers, expenses: orderedExpenses } })
}
