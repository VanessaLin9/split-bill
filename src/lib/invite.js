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
