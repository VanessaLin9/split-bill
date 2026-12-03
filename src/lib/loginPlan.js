import { DEFAULT_MEMBER_NAMES } from './storage'

export function hasLocalContent(data) {
  const trip = data.trip
  return trip.expenses.length > 0 || trip.name.trim().length > 0 ||
    JSON.stringify(trip.members.map(member => member.name).sort()) !== JSON.stringify([...DEFAULT_MEMBER_NAMES].sort())
}
export function planLogin({ local, cloudTrips, lastSelected, uid, decision, invite = false, manual = false }) {
  const selected = cloudTrips.find(trip => trip.id === lastSelected) ||
    [...cloudTrips].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0]
  const answered = decision || invite || (!manual && cloudTrips.some(trip => trip.id === local.trip.id))
  if (!cloudTrips.length && answered) return { type: 'create-empty' }
  if (selected && answered) return { type: 'use-cloud', id: selected.id }
  if (!cloudTrips.length) return { type: hasLocalContent(local) ? 'needs-upload-prompt' : 'create-empty' }
  if (!hasLocalContent(local)) return { type: 'use-cloud', id: selected.id }
  const conflict = cloudTrips.find(trip => trip.id === local.trip.id)
  if (conflict) return { type: 'conflict-prompt', id: conflict.id, canOverwrite: !!uid && conflict.ownerUid === uid }
  return { type: 'new-upload-prompt', id: selected.id }
}
