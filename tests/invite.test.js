import { afterEach, expect, it, vi } from 'vitest'
import { makeToken, buildInviteLink, parseJoinHash } from '../src/lib/invite'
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
