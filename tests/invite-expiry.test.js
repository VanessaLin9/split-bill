import { afterEach, describe, expect, it, vi } from 'vitest'
import { setup } from './helpers/cloudStore'

const user = { uid: 'o' }, now = Date.parse('2026-12-01T06:30:00Z')
afterEach(() => vi.restoreAllMocks())

describe('invite expiry storage and join races', () => {
  it.each([undefined, 1, 7, 30, null])('writes an exact Timestamp/null invite with expiry %s', async days => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const { store, batches, f } = setup()
    const timestamp = vi.spyOn(f.Timestamp, 'fromMillis')
    const invite = await store.createInvite('t', 'viewer', 'Trip', user, [], days)
    const written = batches[0][0][2], expected = days === null ? null : now + (days ?? 7) * 86400000
    expect(Object.keys(written).sort()).toEqual(['role', 'revoked', 'tripName', 'createdAt', 'createdBy', 'expiresAt'].sort())
    if (days === null) { expect(written.expiresAt).toBeNull(); expect(timestamp).not.toHaveBeenCalled() }
    else { expect(timestamp).toHaveBeenCalledWith(expected); expect(written.expiresAt.toMillis()).toBe(expected) }
    expect(invite).toMatchObject({ expiresAt: expected, expired: false })
  })
  it('defaults an omitted sixth argument to seven days and also expires editor-created links', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const { store, documents, batches } = setup()
    documents.set('trips/t', { ownerUid: 'owner', memberUids: ['owner', 'o'], roles: { o: 'editor' } })
    documents.set('trips/t/invites/old', { createdBy: 'o', revoked: false })
    const invite = await store.createInvite('t', 'editor', 'Trip', user, ['old'])
    expect(batches[0][1][2].expiresAt.toMillis()).toBe(now + 7 * 86400000)
    expect(invite.expiresAt).toBe(now + 7 * 86400000)
    await expect(store.createInvite('t', 'viewer', 'Trip', user, [], 2)).rejects.toThrow('cloud/invalid-expiry')
  })
  it.each([-1, 0, 1, null, undefined])('normalizes a Timestamp or legacy expiry (%s)', async offset => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const { store, documents, f } = setup()
    const data = { role: 'viewer', revoked: false }
    if (offset !== undefined) data.expiresAt = offset === null ? null : f.Timestamp.fromMillis(now + offset)
    documents.set('trips/t/invites/link', data)
    const expired = offset !== null && offset !== undefined && offset <= 0
    if (expired) await expect(store.getInvite('t', 'link')).rejects.toThrow('cloud/link-expired')
    else {
      expect(await store.getInvite('t', 'link')).toMatchObject({ expiresAt: offset == null ? null : now + offset, expired: false })
      await store.joinTrip('t', 'link', user)
    }
    expect(await store.listInvites('t', user, 'owner')).toEqual([
      { ...data, token: 'link', expiresAt: offset == null ? null : now + offset, expired },
    ])
  })
  it('keeps revoked/missing/invalid-role errors distinct, even for expired revoked links', async () => {
    const { store, documents, f } = setup()
    documents.set('trips/t/invites/revoked', { role: 'viewer', revoked: true, expiresAt: f.Timestamp.fromMillis(0) })
    documents.set('trips/t/invites/invalid', { role: 'owner', revoked: false })
    for (const token of ['revoked', 'missing', 'invalid']) await expect(store.getInvite('t', token)).rejects.toThrow('cloud/invalid-link')
  })
  it.each([true, false])('re-fetches once after permission-denied and identifies expiry (%s)', async expires => {
    vi.spyOn(Date, 'now').mockReturnValue(now)
    const { store, documents, f } = setup()
    documents.set('trips/t/invites/link', { role: 'viewer', revoked: false, expiresAt: f.Timestamp.fromMillis(now + 1) })
    const rejection = { code: 'permission-denied' }
    f.writeBatch = () => ({ set() {}, update() {}, async commit() {
      if (expires) documents.get('trips/t/invites/link').expiresAt = f.Timestamp.fromMillis(now)
      throw rejection
    } })
    const joining = store.joinTrip('t', 'link', user)
    if (expires) await expect(joining).rejects.toThrow('cloud/link-expired')
    else await expect(joining).rejects.toBe(rejection)
    expect(f.getDoc.mock.calls.filter(([path]) => path === 'trips/t/invites/link')).toHaveLength(2)
  })
  it('does not re-fetch for unrelated errors and existing members bypass expired invites', async () => {
    const { store, documents, f } = setup()
    documents.set('trips/t', { memberUids: ['o'] })
    documents.set('trips/t/invites/link', { role: 'viewer', revoked: false, expiresAt: f.Timestamp.fromMillis(0) })
    await store.joinTrip('t', 'link', user)
    expect(f.getDoc).toHaveBeenCalledTimes(1)
    documents.delete('trips/t')
    documents.get('trips/t/invites/link').expiresAt = null
    f.getDoc.mockClear()
    const rejection = { code: 'unavailable' }
    f.writeBatch = () => ({ set() {}, update() {}, commit: () => Promise.reject(rejection) })
    await expect(store.joinTrip('t', 'link', user)).rejects.toBe(rejection)
    expect(f.getDoc.mock.calls.filter(([path]) => path === 'trips/t/invites/link')).toHaveLength(1)
  })
})
