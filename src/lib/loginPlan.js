import { DEFAULT_MEMBER_NAMES } from './storage'

export function hasLocalContent(data) {
  const trip = data.trip
  return trip.expenses.length > 0 || trip.name.trim().length > 0 ||
    JSON.stringify(trip.members.map(member => member.name).sort()) !== JSON.stringify([...DEFAULT_MEMBER_NAMES].sort())
}
export function planLogin({ local, cloudTrips, lastSelected }) {
  const selected = cloudTrips.find(trip => trip.id === lastSelected) ||
    [...cloudTrips].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0]
  if (!cloudTrips.length) return { type: hasLocalContent(local) ? 'needs-upload-prompt' : 'create-empty' }
  if (!hasLocalContent(local)) return { type: 'use-cloud', id: selected.id }
  if (cloudTrips.some(trip => trip.id === local.trip.id)) return { type: 'conflict-prompt', id: local.trip.id }
  return { type: 'new-upload-prompt', id: selected.id }
}
