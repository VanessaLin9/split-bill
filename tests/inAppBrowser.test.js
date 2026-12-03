import { describe, expect, it, vi } from 'vitest'
import { detectInAppBrowser, browserLoginError, loginLink, lineExternalUrl, createLineRedirect, copyLoginLink } from '../src/lib/inAppBrowser'
import { capturePendingInvite, pendingJoinKey } from '../src/lib/invite'
const token = 'a'.repeat(43), hash = `#join=trip.id.${token}`
const memory = () => { const map = new Map(); return { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) } }
describe('in-app browser handling', () => {
  it.each([
    ['Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36 Line/14.1.0', 'line'],
    ['Mozilla/5.0 iPhone Instagram 312.0.0', 'instagram'], ['Mozilla iPhone [FBAN/FBIOS;FBAV/400.0]', 'facebook'],
    ['Mozilla Android FB_IAB/FB4A', 'facebook'], ['Mozilla Messenger/400', 'facebook'],
    ['Mozilla/5.0 iPhone Version/17.0 Mobile Safari/604.1', null],
    ['Mozilla/5.0 Android Chrome/120 Mobile Safari/537.36', null],
  ])('detects %s', (ua, expected) => { expect(detectInAppBrowser(ua)).toBe(expected) })
  it('puts the LINE query before the exact invitation hash and never adds it twice', () => {
    const href = `https://host/split-bill/?x=1${hash}`
    const url = lineExternalUrl({ href })
    expect(url).toBe(`https://host/split-bill/?x=1&openExternalBrowser=1${hash}`)
    expect(lineExternalUrl({ href: url })).toBeNull()
    expect(lineExternalUrl({ href: `https://host/split-bill/?openExternalBrowser=0${hash}` })).toBeNull()
    expect(lineExternalUrl({ href: `https://host/split-bill/${hash}` })).toBe(`https://host/split-bill/?openExternalBrowser=1${hash}`)
  })
  it('redirects only once per page and persists an invitation before the browser hop', () => {
    const storage = memory(), location = { origin: 'https://host', href: `https://host/split-bill/${hash}`, hash }
    const pending = capturePendingInvite({ storage, location })
    location.replace = vi.fn(() => { expect(JSON.parse(storage.getItem(pendingJoinKey))).toEqual(pending) })
    const redirect = createLineRedirect()
    expect(redirect(location, 'Instagram')).toBeNull()
    expect(redirect(location, 'Line/14')).toContain('openExternalBrowser=1#join=')
    expect(redirect(location, 'Line/14')).toBeNull(); expect(location.replace).toHaveBeenCalledOnce()
  })
  it('copies a base-aware URL with the pending hash, and plain URL otherwise', async () => {
    const pending = { tripId: 'trip.id', token }, location = { origin: 'https://host' }
    const link = loginLink(pending, location, '/split-bill/')
    expect(link).toBe(`https://host/split-bill/${hash}`)
    expect(loginLink(null, location, '/split-bill/')).toBe('https://host/split-bill/')
    const writeText = vi.fn().mockResolvedValue()
    expect(await copyLoginLink(link, { navigator: { clipboard: { writeText } } })).toBe(true)
    expect(writeText).toHaveBeenCalledWith(link)
  })
  it('falls back to a temporary textarea when clipboard is missing or rejected', async () => {
    for (const navigator of [{}, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } }]) {
      const field = { setAttribute: vi.fn(), style: {}, select: vi.fn(), remove: vi.fn() }
      const document = { createElement: vi.fn(() => field), body: { appendChild: vi.fn() }, execCommand: vi.fn(() => true) }
      expect(await copyLoginLink('link', { navigator, document })).toBe(true)
      expect(field.value).toBe('link'); expect(field.select).toHaveBeenCalledOnce()
      expect(document.execCommand).toHaveBeenCalledWith('copy'); expect(field.remove).toHaveBeenCalledOnce()
      document.execCommand.mockImplementation(() => { throw new Error('no copy') })
      expect(await copyLoginLink('link', { navigator, document })).toBe(false)
    }
  })
  it.each(['auth/web-storage-unsupported', 'auth/disallowed-useragent', 'disallowed_useragent', 'auth/operation-not-supported-in-this-environment'])('recognizes login browser restrictions: %s', code => {
    expect(browserLoginError(code)).toBe(true)
  })
})
