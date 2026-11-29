import { sanitizeV3 } from './storage'

// Firestore rejects undefined, even inside nested objects and arrays.
export function stripUndefined(value) {
  if (Array.isArray(value)) return value.filter(item => item !== undefined).map(stripUndefined)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined).map(([key, item]) => [key, stripUndefined(item)]))
  return value
}

export function tripToCloud(data, uid) {
  const { id, members, expenses, ...trip } = stripUndefined(sanitizeV3(data).trip)
  return { id, trip: { ...trip, schemaVersion: 3, ownerUid: uid, memberUids: [uid],
    memberOrder: members.map(member => member.id), expenseOrder: expenses.map(expense => expense.id) },
    members: members.map(({ id, ...member }) => ({ id, data: member })),
    expenses: expenses.map(({ id, ...expense }) => ({ id, data: expense })),
  }
}

export function cloudToTrip({ id, trip, members = [], expenses = [] }) {
  const { ownerUid, memberUids, schemaVersion, memberOrder = [], expenseOrder = [], ...fields } = trip
  const ordered = (rows, ids) => {
    const rank = new Map(ids.map((id, index) => [id, index]))
    return rows.map(row => ({ ...row.data, id: row.id }))
      .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
  }
  return sanitizeV3({ schemaVersion: 3, trip: { ...fields, id,
    members: ordered(members, memberOrder), expenses: ordered(expenses, expenseOrder) } })
}
