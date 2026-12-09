export function makeToken() {
  if (!globalThis.crypto?.getRandomValues) throw new Error('cloud/crypto-unavailable')
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}
export function buildInviteLink(tripId, token, location = globalThis.location, base = import.meta.env.BASE_URL) {
  return `${location.origin}${base}#join=${tripId}.${token}`
}
export function parseJoinHash(hash) {
  if (!hash?.startsWith('#join=')) return null
  const value = hash.slice(6), dot = value.lastIndexOf('.')
  const tripId = value.slice(0, dot), token = value.slice(dot + 1)
  return dot > 0 && /^[\w.-]+$/.test(tripId) && /^[\w-]{20,}$/.test(token) ? { tripId, token } : null
}

export function inferInviteExpiryDays(invite) {
  if (invite.expiresAt == null) return null
  const duration = invite.expiresAt - Date.parse(invite.createdAt)
  // Allow up to five minutes of clock drift between creation and expiry timestamps.
  return [1, 7, 30].find(days => Math.abs(duration - days * 86400000) <= 5 * 60000)
}

export const pendingJoinKey = 'split-bill:pending-join'
export const pendingJoinMaxAge = 7 * 24 * 60 * 60 * 1000
export function clearPendingInvite(storage = globalThis.localStorage) {
  try { storage?.removeItem(pendingJoinKey) } catch { /* storage can be unavailable */ }
}
export function capturePendingInvite({ storage = globalThis.localStorage, location = globalThis.location, now = Date.now() } = {}) {
  const hashInvite = parseJoinHash(location?.hash)
  if (location?.hash?.startsWith('#join=')) {
    if (!hashInvite) { clearPendingInvite(storage); return null }
    const pending = { ...hashInvite, savedAt: now }
    try { storage?.setItem(pendingJoinKey, JSON.stringify(pending)) } catch { /* keep in memory */ }
    return pending
  }
  try {
    const saved = JSON.parse(storage?.getItem(pendingJoinKey) || 'null')
    if (saved && Number.isFinite(saved.savedAt) && now >= saved.savedAt && now - saved.savedAt < pendingJoinMaxAge &&
      parseJoinHash(`#join=${saved.tripId}.${saved.token}`)) return saved
  } catch { /* corrupt entries expire too */ }
  clearPendingInvite(storage)
  return null
}
