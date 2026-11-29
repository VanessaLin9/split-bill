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
