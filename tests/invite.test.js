import { afterEach, expect, it, vi } from 'vitest'
import { makeToken, buildInviteLink, parseJoinHash, inferInviteExpiryDays } from '../src/lib/invite'
afterEach(() => vi.unstubAllGlobals())
it('makes distinct 256-bit url-safe tokens and requires secure randomness', () => {
  const a = makeToken(), b = makeToken()
  expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/); expect(b).not.toBe(a)
  vi.stubGlobal('crypto', undefined)
  expect(makeToken).toThrow('crypto-unavailable')
})
it('builds a base-aware hash link and splits on the last dot', () => {
  const token = makeToken()
  expect(buildInviteLink('trip.id', token, { origin: 'https://host' }, '/split-bill/'))
    .toBe(`https://host/split-bill/#join=trip.id.${token}`)
  expect(parseJoinHash(`#join=trip.id.${token}`)).toEqual({ tripId: 'trip.id', token })
  for (const hash of ['', '#other=x', '#join=', '#join=x', '#join=.abc', '#join=x.short', '#join=a/b.' + token, '#join=x.' + token + '&x=y']) expect(parseJoinHash(hash)).toBeNull()
})

it.each([1, 7, 30])('infers %s days with up to five minutes of timestamp drift', days => {
  const createdAt = '2026-12-01T00:00:00Z'
  for (const drift of [-300000, -120000, 0, 120000, 300000]) {
    expect(inferInviteExpiryDays({ createdAt, expiresAt: Date.parse(createdAt) + days * 86400000 + drift })).toBe(days)
  }
  for (const drift of [-300001, 300001]) {
    expect(inferInviteExpiryDays({ createdAt, expiresAt: Date.parse(createdAt) + days * 86400000 + drift })).toBeUndefined()
  }
})
it('treats null or missing expiry as unlimited even without a creation date', () => {
  expect(inferInviteExpiryDays({ expiresAt: null })).toBeNull()
  expect(inferInviteExpiryDays({})).toBeNull()
})
it.each([undefined, '', 'invalid'])('cannot infer a finite duration from invalid createdAt (%s)', createdAt => {
  expect(inferInviteExpiryDays({ createdAt, expiresAt: Date.parse('2026-12-02T00:00:00Z') })).toBeUndefined()
})
it.each([0, -1, 2, 365])('does not snap an unsupported duration (%s days)', days => {
  const createdAt = '2026-12-01T00:00:00Z'
  expect(inferInviteExpiryDays({ createdAt, expiresAt: Date.parse(createdAt) + days * 86400000 })).toBeUndefined()
})

it('expires and removes corrupt pending invites from localStorage', async () => {
  const { capturePendingInvite, pendingJoinKey, pendingJoinMaxAge } = await import('../src/lib/invite')
  let value = null
  const storage = { getItem: () => value, setItem: (key, next) => { value = next }, removeItem: vi.fn(() => { value = null }) }
  expect(pendingJoinMaxAge).toBe(7 * 24 * 60 * 60 * 1000)
  const token = makeToken(), now = 100000000
  const saved = capturePendingInvite({ storage, location: { hash: `#join=t.${token}` }, now })
  expect(saved).toEqual({ tripId: 't', token, savedAt: now })
  expect(capturePendingInvite({ storage, location: {}, now: now + pendingJoinMaxAge - 1 })).toEqual(saved)
  expect(capturePendingInvite({ storage, location: {}, now: now + pendingJoinMaxAge })).toBeNull()
  expect(storage.removeItem).toHaveBeenCalledWith(pendingJoinKey)
  for (const corrupt of ['{', '{}', JSON.stringify({ tripId: 't', token }), JSON.stringify({ ...saved, savedAt: now + 1 }), JSON.stringify({ ...saved, token: 'bad' })]) {
    value = corrupt
    expect(capturePendingInvite({ storage, location: {}, now })).toBeNull()
    expect(value).toBeNull()
  }
})
