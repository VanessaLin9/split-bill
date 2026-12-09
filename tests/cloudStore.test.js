import { describe, expect, it, vi } from 'vitest'
import { createCloudStore } from '../src/lib/cloudStore'
import { defaultTrip } from '../src/lib/storage'

import { setup } from './helpers/cloudStore'

const clone = value => JSON.parse(JSON.stringify(value))
const user = { uid: 'o', displayName: 'Owner', email: 'private' }
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }

describe('Firestore collaboration writes', () => {
  it('strips claims from member creates/renames, always merges, and ignores claim-only diffs', async () => {
    const { store, batches } = setup(), data = defaultTrip(), id = data.trip.id
    data.trip.members[0].claimedBy = 'o'
    await store.createTrip(data, user)
    const memberOps = batches.flat().filter(op => op[1].includes('/members/'))
    expect(memberOps).toHaveLength(3)
    for (const op of memberOps) { expect(op[2]).not.toHaveProperty('claimedBy'); expect(op[3]).toEqual({ merge: true }) }
    batches.length = 0
    const next = clone(data); next.trip.members[0].claimedBy = 'concurrent'
    await store.saveChanges(data, next, 'editor', user)
    expect(batches).toEqual([])
    next.trip.members[0].name = 'Renamed'
    await store.saveChanges(data, next, 'editor', user)
    expect(batches[0][1]).toEqual(['set', `trips/${id}/members/${next.trip.members[0].id}`, { name: 'Renamed', order: 0 }, { merge: true }])
  })
  it('claims in exactly one batch containing only a claim set and member update', async () => {
    const { store, batches, f, snap } = setup()
    f.getDocFromServer = vi.fn(async () => snap(undefined))
    await store.claimMember('t', 'm', user)
    expect(f.getDocFromServer).toHaveBeenCalledOnce()
    expect(f.getDocFromServer).toHaveBeenCalledWith('trips/t/claims/o')
    expect(f.getDoc).not.toHaveBeenCalled()
    expect(batches).toEqual([[
      ['set', 'trips/t/claims/o', { memberId: 'm', claimedAt: expect.any(String) }],
      ['update', 'trips/t/members/m', { claimedBy: 'o' }],
    ]])
  })
  it.each([
    ['成員已刪除', 'old', undefined],
    ['成員缺少 claimedBy', 'old', { name: 'Old' }],
    ['成員改由別人認領', 'old', { claimedBy: 'other' }],
    ['同一成員缺少 claimedBy', 'm', { name: 'M' }],
  ])('認領前先刪除殘留紀錄：%s', async (_, oldId, member) => {
    const { store, batches, f, snap, documents } = setup()
    documents.set('trips/t/claims/o', { memberId: oldId })
    if (member) documents.set(`trips/t/members/${oldId}`, member)
    f.getDocFromServer = vi.fn(async path => snap(documents.get(path)))
    await store.claimMember('t', 'm', user)
    expect(f.getDocFromServer.mock.calls).toEqual([['trips/t/claims/o'], [`trips/t/members/${oldId}`]])
    expect(f.getDoc).not.toHaveBeenCalled()
    expect(batches).toEqual([
      [['delete', 'trips/t/claims/o']],
      [['set', 'trips/t/claims/o', { memberId: 'm', claimedAt: expect.any(String) }],
        ['update', 'trips/t/members/m', { claimedBy: 'o' }]],
    ])
  })
  it.each(['m', 'other'])('保留有效認領，嘗試認領 %s 時回報明確錯誤', async target => {
    const { store, documents, batches } = setup()
    documents.set('trips/t/claims/o', { memberId: 'm' })
    documents.set('trips/t/members/m', { claimedBy: 'o' })
    await expect(store.claimMember('t', target, user)).rejects.toMatchObject({ code: 'cloud/already-claimed' })
    expect(batches).toEqual([])
  })
  it.each(['claim-read', 'member-read', 'delete'])('認領前 %s 失敗時保留錯誤，不送出新認領', async failure => {
    const { store, documents, batches, f } = setup(), error = { code: 'unavailable' }
    documents.set('trips/t/claims/o', { memberId: 'old' })
    if (failure === 'claim-read') f.getDocFromServer.mockRejectedValueOnce(error)
    if (failure === 'member-read') f.getDocFromServer.mockImplementation(async path => {
      if (path.includes('/members/')) throw error
      return { exists: () => true, data: () => ({ memberId: 'old' }) }
    })
    if (failure === 'delete') vi.spyOn(f, 'writeBatch').mockImplementation(() => ({ delete: vi.fn(), commit: vi.fn().mockRejectedValue(error) }))
    await expect(store.claimMember('t', 'm', user)).rejects.toBe(error)
    expect(batches).toEqual([])
  })
  it('等待殘留紀錄刪除成功，才送出認領批次', async () => {
    const { store, documents, f, batches } = setup()
    documents.set('trips/t/claims/o', { memberId: 'old' })
    let finish
    const deleted = new Promise(resolve => { finish = resolve }), original = f.writeBatch
    const writes = vi.spyOn(f, 'writeBatch').mockImplementation(() => {
      const batch = original(), commit = batch.commit
      batch.commit = async () => { await deleted; return commit() }
      return batch
    })
    const claiming = store.claimMember('t', 'm', user)
    await tick()
    expect(writes).toHaveBeenCalledTimes(1)
    expect(batches).toEqual([])
    finish(); await claiming
    expect(batches).toHaveLength(2)
  })
  it.each(['o', 'another-account'])('unclaims self/owner-cleared account %s atomically', async uid => {
    const { store, documents, batches, f } = setup()
    documents.set(`trips/t/claims/${uid}`, { memberId: 'm' })
    documents.set('trips/t/members/m', { name: 'M', claimedBy: uid })
    await store.unclaimMember('t', uid)
    expect(f.getDoc).toHaveBeenCalledWith(`trips/t/claims/${uid}`)
    expect(batches).toEqual([[
      ['delete', `trips/t/claims/${uid}`], ['update', 'trips/t/members/m', { claimedBy: { delete: true } }],
    ]])
  })
  it('deletes just an orphan claim and no-ops for a missing claim', async () => {
    const { store, documents, batches } = setup()
    await store.unclaimMember('t', 'missing'); expect(batches).toEqual([])
    documents.set('trips/t/claims/o', { memberId: 'deleted' })
    await store.unclaimMember('t', 'o')
    expect(batches).toEqual([[['delete', 'trips/t/claims/o']]])
  })
  it.each(['leave', 'remove'])('cleans claims in the same %s batch and handles deleted rows', async action => {
    const { store, documents, batches } = setup()
    documents.set('trips/t', { ownerUid: 'owner' })
    documents.set('trips/t/claims/o', { memberId: 'm' })
    documents.set('trips/t/members/m', { claimedBy: 'o' })
    const run = () => action === 'leave' ? store.leaveTrip('t', user) : store.removeMember('t', 'o')
    await run()
    expect(batches).toHaveLength(1)
    expect(batches[0]).toHaveLength(5)
    expect(batches[0].slice(-2)).toEqual([['delete', 'trips/t/claims/o'], ['update', 'trips/t/members/m', { claimedBy: { delete: true } }]])
    documents.delete('trips/t/members/m'); batches.length = 0
    await run()
    expect(batches[0]).toHaveLength(4)
    expect(batches[0].at(-1)).toEqual(['delete', 'trips/t/claims/o'])
  })
  it('lists all invites for owners and queries only createdBy for editors; viewers cannot list', async () => {
    const { store, documents, f } = setup()
    documents.set('trips/t/invites/own', { createdBy: 'o' })
    documents.set('trips/t/invites/other', { createdBy: 'other' })
    expect(await store.listInvites('t', user, 'owner')).toHaveLength(2)
    expect(f.getDocs).toHaveBeenLastCalledWith('trips/t/invites')
    expect(await store.listInvites('t', user, 'editor')).toEqual([{ token: 'own', createdBy: 'o', expiresAt: null, expired: false }])
    expect(f.where).toHaveBeenCalledWith('createdBy', '==', 'o')
    expect(f.getDocs).toHaveBeenLastCalledWith(['trips/t/invites', ['createdBy', '==', 'o']])
    await expect(store.listInvites('t', user, 'viewer')).rejects.toThrow('read-only')
  })
  it('keeps older listInvites(id) callers scoped using the authenticated account and trip role', async () => {
    const { f, documents } = setup()
    documents.set('trips/t', { ownerUid: 'owner', memberUids: ['owner', 'editor', 'viewer'], roles: { editor: 'editor', viewer: 'viewer' } })
    documents.set('trips/t/invites/own', { createdBy: 'editor' })
    documents.set('trips/t/invites/other', { createdBy: 'owner' })
    const as = uid => createCloudStore(async () => ({ db: {}, auth: { currentUser: { uid } }, firestore: f }))
    expect(await as('owner').listInvites('t')).toHaveLength(2)
    expect(await as('editor').listInvites('t')).toEqual([{ token: 'own', createdBy: 'editor', expiresAt: null, expired: false }])
    await expect(as('viewer').listInvites('t')).rejects.toThrow('read-only')
  })
  it('allows editor creation/regeneration of own links and rejects others before writing', async () => {
    const { store, documents, batches, f } = setup()
    documents.set('trips/t', { ownerUid: 'owner', memberUids: ['owner', 'o'], roles: { o: 'editor' } })
    documents.set('trips/t/invites/own', { createdBy: 'o', role: 'viewer', revoked: false })
    documents.set('trips/t/invites/other', { createdBy: 'owner', role: 'viewer', revoked: false })
    const invite = await store.createInvite('t', 'viewer', 'Trip', user)
    expect(batches[0]).toEqual([['set', `trips/t/invites/${invite.token}`, { role: 'viewer', revoked: false, tripName: 'Trip', createdAt: expect.any(String), createdBy: 'o', expiresAt: { toMillis: expect.any(Function) } }]])
    batches.length = 0
    await store.createInvite('t', 'viewer', 'Trip', user, ['own'])
    expect(batches[0][0]).toEqual(['update', 'trips/t/invites/own', { revoked: true }])
    batches.length = 0
    await expect(store.createInvite('t', 'viewer', 'Trip', user, ['own', 'other'])).rejects.toThrow('not-invite-creator')
    await expect(store.createInvite('t', 'owner', 'Trip', user)).rejects.toThrow('invalid-role')
    expect(batches).toEqual([])
    await store.revokeInvite('t', 'own')
    expect(f.updateDoc).toHaveBeenCalledWith('trips/t/invites/own', { revoked: true })
  })
  it('creates a parent and exact owner people profile in the same batch, chunks 500', async () => {
    const { store, batches } = setup(), data = defaultTrip()
    data.trip.members = Array.from({ length: 1000 }, (_, i) => ({ id: `m${i}`, name: `M${i}` }))
    await store.createTrip(data, user)
    expect(batches.map(b => b.length)).toEqual([500, 500, 3])
    expect(batches[0][1]).toMatchObject(['set', `trips/${data.trip.id}`, { ownerUid: 'o', memberUids: ['o'], roles: {} }])
    expect(batches[0][2]).toEqual(['set', `trips/${data.trip.id}/people/o`, { displayName: 'Owner', photoURL: '', joinedAt: expect.any(String) }])
  })
  it('diffs only changed/new/removed rows and only permitted trip fields for editors', async () => {
    const { store, batches } = setup(), prev = defaultTrip(), next = clone(prev), id = prev.trip.id
    next.trip.name = 'changed'; next.trip.ownerUid = 'forged'; next.trip.roles = { o: 'owner' }
    const removed = next.trip.members.pop(); next.trip.members[0].name = 'changed'
    await store.saveChanges(prev, next, 'editor', user)
    expect(batches.flat()).toEqual([
      ['update', `trips/${id}`, { name: 'changed', updatedAt: next.trip.updatedAt }],
      ['set', `trips/${id}/members/${next.trip.members[0].id}`, expect.objectContaining({ name: 'changed', order: 0 }), { merge: true }],
      ['delete', `trips/${id}/members/${removed.id}`],
    ])
    expect(Object.keys(batches[0][0][2]).sort()).toEqual(['name', 'updatedAt'])
    batches.length = 0
    await store.saveChanges(prev, prev, 'owner', user); expect(batches).toEqual([])
    await expect(store.saveChanges(prev, next, 'viewer', user)).rejects.toThrow('read-only')
    expect(batches).toEqual([])
  })
  it('never writes unchanged expenses when another row changes', async () => {
    const { store, batches } = setup(), prev = defaultTrip(), a = prev.trip.members[0].id
    prev.trip.expenses = ['e1', 'e2'].map(id => ({ id, amount: 10, paidBy: a, sharedWith: [a], currency: 'TWD' }))
    const next = clone(prev); next.trip.expenses[0].description = 'new'
    await store.saveChanges(prev, next, 'editor', user)
    expect(batches.flat().filter(op => op[1].includes('/expenses/')).map(op => op[1])).toEqual([`trips/${prev.trip.id}/expenses/e1`])
  })
  it.each(['owner', 'editor'])('saveChanges 刪除成員後只清理 %s 有權限刪除的 claims', async role => {
    const { store, documents, batches, f } = setup(), prev = defaultTrip(), next = clone(prev), id = prev.trip.id
    const removed = next.trip.members.pop(), kept = next.trip.members[0]
    // previous 沒有 claimedBy；用伺服器查詢找出所有指向已刪成員的紀錄。
    for (const uid of ['o', 'other']) documents.set(`trips/${id}/claims/${uid}`, { memberId: removed.id })
    documents.set(`trips/${id}/claims/kept`, { memberId: kept.id })
    f.getDocsFromServer = vi.fn(f.getDocs)
    await store.saveChanges(prev, next, role, user)
    expect(f.getDocsFromServer).toHaveBeenCalledOnce()
    expect(f.getDocsFromServer).toHaveBeenCalledWith([`trips/${id}/claims`, ['memberId', '==', removed.id]])
    expect(batches[0]).toContainEqual(['delete', `trips/${id}/members/${removed.id}`])
    expect(batches[1]).toEqual((role === 'owner' ? ['o', 'other'] : ['o']).map(uid => ['delete', `trips/${id}/claims/${uid}`]))
  })
  it('沒有刪除成員時不查 claims', async () => {
    const { store, f } = setup(), prev = defaultTrip(), next = clone(prev)
    next.trip.members[0].name = 'Rename'
    await store.saveChanges(prev, next, 'owner', user)
    await store.saveChanges(next, next, 'owner', user)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
  })
  it('等待所有分批成員寫入成功後才查詢、清理 claims', async () => {
    const { store, documents, f, batches } = setup(), prev = defaultTrip()
    prev.trip.members = Array.from({ length: 501 }, (_, i) => ({ id: `m${i}`, name: `M${i}` }))
    const next = clone(prev), removed = next.trip.members.pop(), id = prev.trip.id
    next.trip.members.forEach(member => { member.name += ' renamed' })
    documents.set(`trips/${id}/claims/o`, { memberId: removed.id })
    const finishes = [], original = f.writeBatch
    vi.spyOn(f, 'writeBatch').mockImplementation(() => {
      const batch = original(), commit = batch.commit
      if (finishes.length < 2) {
        const pending = new Promise(resolve => { finishes.push(resolve) })
        batch.commit = async () => { await pending; return commit() }
      }
      return batch
    })
    const saving = store.saveChanges(prev, next, 'owner', user)
    await tick()
    expect(finishes).toHaveLength(2)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
    finishes[0](); await tick()
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
    finishes[1](); await saving
    expect(batches.map(batch => batch.length)).toEqual([500, 2, 1])
    expect(batches[1]).toContainEqual(['delete', `trips/${id}/members/${removed.id}`])
    expect(batches[2]).toEqual([['delete', `trips/${id}/claims/o`]])
  })
  it.each(['query', 'delete'])('清理 claims 的 %s 失敗不影響成員刪除，會記錄警告並繼續清理其他成員', async failure => {
    const { store, documents, f, batches } = setup(), prev = defaultTrip(), next = clone(prev), id = prev.trip.id
    const [first, second] = next.trip.members.splice(0, 2), error = { code: 'permission-denied' }
    documents.set(`trips/${id}/claims/o`, { memberId: first.id })
    documents.set(`trips/${id}/claims/other`, { memberId: second.id })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    if (failure === 'query') f.getDocsFromServer.mockRejectedValueOnce(error)
    else {
      const original = f.writeBatch
      let calls = 0
      vi.spyOn(f, 'writeBatch').mockImplementation(() => {
        const batch = original()
        if (++calls === 2) batch.commit = vi.fn().mockRejectedValue(error)
        return batch
      })
    }
    try {
      await expect(store.saveChanges(prev, next, 'owner', user)).resolves.toBeUndefined()
      for (const member of [first, second]) expect(batches[0]).toContainEqual(['delete', `trips/${id}/members/${member.id}`])
      expect(batches.at(-1)).toEqual([['delete', `trips/${id}/claims/other`]])
      expect(warn).toHaveBeenCalledOnce()
      expect(warn).toHaveBeenCalledWith('刪除成員後清理認領紀錄失敗', { tripId: id, memberId: first.id }, error)
    } finally { warn.mockRestore() }
  })
  it('成員刪除失敗時回報錯誤，不執行 claims 清理', async () => {
    const { store, f } = setup(), prev = defaultTrip(), next = clone(prev), error = { code: 'permission-denied' }
    next.trip.members.pop()
    vi.spyOn(f, 'writeBatch').mockImplementation(() => ({ update: vi.fn(), delete: vi.fn(), commit: vi.fn().mockRejectedValue(error) }))
    await expect(store.saveChanges(prev, next, 'owner', user)).rejects.toBe(error)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
  })
  it.each(['viewer', 'editor'])('joins using exactly three ops with invite role %s', async role => {
    const { store, documents, batches } = setup()
    documents.set('trips/t/invites/token', { role, revoked: false })
    await store.joinTrip('t', 'token', user)
    expect(batches).toHaveLength(1)
    expect(batches[0]).toEqual([
      ['set', 'trips/t/joins/o', { token: 'token', joinedAt: expect.any(String) }],
      ['set', 'trips/t/people/o', { displayName: 'Owner', photoURL: '', joinedAt: expect.any(String) }],
      ['update', 'trips/t', { memberUids: { union: 'o' }, 'roles.o': role }],
    ])
  })
  it.each([undefined, { role: 'editor', revoked: true }])('rejects missing/revoked invites without writes', async invite => {
    const { store, documents, batches } = setup()
    if (invite) documents.set('trips/t/invites/token', invite)
    await expect(store.joinTrip('t', 'token', user)).rejects.toThrow('invalid-link'); expect(batches).toEqual([])
  })
  it('opens an already joined trip even with a revoked link', async () => {
    const { store, documents, batches } = setup()
    documents.set('trips/t', { ownerUid: 'o', memberUids: ['o'] })
    await store.joinTrip('t', 'revoked', user); expect(batches).toEqual([])
  })
  it('can explicitly delete a dangling expense without losing it during conversion', async () => {
    const { store, batches } = setup(), prev = defaultTrip()
    prev.trip.expenses = [{ id: 'dangling', amount: 10, paidBy: 'deleted', sharedWith: ['deleted'], currency: 'TWD' }]
    const next = clone(prev); next.trip.expenses = []
    await store.saveChanges(prev, next, 'editor', user)
    expect(batches.flat()).toContainEqual(['delete', `trips/${prev.trip.id}/expenses/dangling`])
  })
  it('uses only member/role updates plus people and joins deletes when leaving/removing', async () => {
    const { store, documents, batches, f } = setup()
    documents.set('trips/t', { ownerUid: 'owner' })
    await store.leaveTrip('t', user); await store.removeMember('t', 'other')
    for (const [i, uid] of ['o', 'other'].entries()) expect(batches[i]).toEqual([
      ['update', 'trips/t', { memberUids: { remove: uid }, [`roles.${uid}`]: { delete: true } }],
      ['delete', `trips/t/people/${uid}`], ['delete', `trips/t/joins/${uid}`],
    ])
    await expect(store.removeMember('t', 'owner')).rejects.toThrow('owner-cannot-leave')
    await store.setRole('t', 'other', 'viewer')
    expect(f.updateDoc).toHaveBeenCalledWith('trips/t', { 'roles.other': 'viewer' })
    await expect(store.setRole('t', 'other', 'owner')).rejects.toThrow('invalid-role')
  })
  it('queues every large-save batch before any server acknowledgement', async () => {
    const { store, f } = setup(), data = defaultTrip(), commits = []
    data.trip.members = Array.from({ length: 1000 }, (_, i) => ({ id: `m${i}`, name: `M${i}` }))
    f.writeBatch = () => ({ set() {}, update() {}, delete() {}, commit: () => new Promise(resolve => commits.push(resolve)) })
    const saving = store.saveChanges(defaultTrip(), data, 'owner', user)
    await tick(); expect(commits).toHaveLength(3)
    commits.forEach(resolve => resolve()); await saving
  })
  it('creates exact invites and regenerates by revoking old tokens atomically', async () => {
    const { store, batches, f, documents } = setup()
    documents.set('trips/t', { ownerUid: 'o' })
    const result = await store.createInvite('t', 'editor', 'Trip', user, ['old1', 'old2'])
    expect(batches[0]).toEqual([
      ['update', 'trips/t/invites/old1', { revoked: true }], ['update', 'trips/t/invites/old2', { revoked: true }],
      ['set', `trips/t/invites/${result.token}`, { role: 'editor', revoked: false, tripName: 'Trip', createdAt: expect.any(String), createdBy: 'o', expiresAt: { toMillis: expect.any(Function) } }],
    ])
    await store.revokeInvite('t', result.token)
    expect(f.updateDoc).toHaveBeenCalledWith(`trips/t/invites/${result.token}`, { revoked: true })
  })
  it('deletes all six subcollections in chunks <=499 with trip strictly last', async () => {
    const { store, documents, batches, events } = setup()
    documents.set('trips/t', { ownerUid: 'o', memberUids: ['o'] })
    documents.set('tripQuota/o', { count: 1 })
    for (const name of ['members', 'claims', 'expenses', 'people', 'joins', 'invites']) for (let i = 0; i < 501; i++) documents.set(`trips/t/${name}/${i}`, {})
    await store.deleteTrip('t')
    expect(batches.map(b => b.length)).toEqual([...Array(6).fill([499, 2]).flat(), 2])
    expect([...new Set(events.slice(0, -2).map(event => event[1].split('/')[2]))]).toEqual(['members', 'claims', 'expenses', 'people', 'joins', 'invites'])
    expect(events.at(-1)).toEqual(['delete', 'trips/t']); expect(events).toHaveLength(3008)
  })
  it('refuses to delete anything when the signed-in user is not the owner (editors can delete rows)', async () => {
    const { f, documents, events } = setup()
    f.getDocFromServer = vi.fn(async path => ({ data: () => documents.get(path) }))
    const store = createCloudStore(async () => ({ db: {}, auth: { currentUser: { uid: 'editor' } }, firestore: f }))
    documents.set('trips/t', { ownerUid: 'o', memberUids: ['o', 'editor'], roles: { editor: 'editor' } })
    documents.set('trips/t/expenses/e1', {})
    await expect(store.deleteTrip('t')).rejects.toThrow('cloud/not-owner')
    expect(events).toEqual([]); expect(f.deleteDoc).not.toHaveBeenCalled()
    const owner = createCloudStore(async () => ({ db: {}, auth: { currentUser: { uid: 'o' } }, firestore: f }))
    await owner.deleteTrip('t')
    expect(events.at(-1)).toEqual(['delete', 'trips/t'])
  })
  it('keeps the parent when a complete server-side subcollection listing is unavailable', async () => {
    const { store, f, documents } = setup()
    documents.set('trips/t', { ownerUid: 'o', memberUids: ['o'] })
    f.getDocsFromServer = vi.fn().mockRejectedValue({ code: 'unavailable' })
    await expect(store.deleteTrip('t')).rejects.toEqual({ code: 'unavailable' })
    expect(f.deleteDoc).not.toHaveBeenCalled()
  })
  it('preserves joinedAt when updating own profile and stores only minimal user info', async () => {
    const { store, documents, f } = setup()
    documents.set('trips/t/people/o', { joinedAt: 'original' })
    await store.ensurePerson('t', user)
    expect(f.setDoc).toHaveBeenCalledWith('trips/t/people/o', { displayName: 'Owner', photoURL: '', joinedAt: 'original' })
    await store.ensureUserDoc(user)
    expect(f.setDoc).toHaveBeenCalledWith('users/o', { displayName: 'Owner', email: 'private', photoURL: '', lastLoginAt: expect.any(String) }, { merge: true })
  })
})

describe('snapshot subscriptions', () => {
  it('queries membership and unsubscribes even before SDK resolves', async () => {
    const { store, f, listeners } = setup()
    const stop = store.subscribeTrips('o', vi.fn(), vi.fn()); await tick()
    expect(f.where).toHaveBeenCalledWith('memberUids', 'array-contains', 'o')
    expect([...listeners.values()][0].options).toEqual({ includeMetadataChanges: true })
    stop(); expect(listeners.size).toBe(0)
    const cancel = store.subscribeTrip('t', vi.fn(), vi.fn()); cancel(); await tick(); expect(listeners.size).toBe(0)
  })
  it('assembles four listeners and forwards metadata changes, deletion and errors', async () => {
    const { store, listeners, snap } = setup(), cb = vi.fn(), err = vi.fn()
    const stop = store.subscribeTrip('t', cb, err); await tick()
    const emit = (path, value) => listeners.get(JSON.stringify(path)).cb(value)
    emit('trips/t', { ...snap(undefined), metadata: { fromCache: true } })
    expect(cb).toHaveBeenLastCalledWith({ id: 't', missing: true, metadata: { fromCache: true } })
    emit('trips/t', snap({ name: 'Trip', ownerUid: 'o', memberUids: ['o'] }))
    for (const name of ['members', 'expenses', 'people']) emit(`trips/t/${name}`, { docs: [], metadata: { hasPendingWrites: name === 'expenses' } })
    await tick(); expect(cb.mock.calls.at(-1)[0]).toMatchObject({ data: { trip: { name: 'Trip' } }, metadata: { hasPendingWrites: true } })
    emit('trips/t', snap({ name: 'Remote', memberUids: ['o'] })); await tick()
    expect(cb.mock.calls.at(-1)[0].data.trip.name).toBe('Remote')
    emit('trips/t', snap(undefined)); expect(cb).toHaveBeenLastCalledWith(null)
    listeners.get(JSON.stringify('trips/t/members')).err({ code: 'unavailable' }); expect(err).toHaveBeenCalled()
    stop(); expect(listeners.size).toBe(0)
  })
})

it('requests access and updates only admin decision fields using server timestamps', async () => {
  const { store, f } = setup()
  await store.requestAccess(user)
  expect(f.setDoc).toHaveBeenLastCalledWith('access/o', { status: 'pending', displayName: 'Owner', email: 'private', photoURL: '', requestedAt: { serverTimestamp: true } })
  await store.setAccessStatus('target', 'suspended', { uid: 'admin' })
  expect(f.updateDoc).toHaveBeenLastCalledWith('access/target', { status: 'suspended', decidedAt: { serverTimestamp: true }, decidedBy: 'admin' })
})
it('subscribes to own access with metadata and admin list ordered by request time', async () => {
  const { store, f, listeners, snap } = setup(), next = vi.fn(), error = vi.fn(), list = vi.fn()
  const off = store.subscribeAccess('u', next, error), offList = store.subscribeAccessList(list, error)
  await tick()
  const own = listeners.get(JSON.stringify('access/u'))
  own.cb({ ...snap({ status: 'approved' }), metadata: { fromCache: true } })
  expect(next).toHaveBeenLastCalledWith({ status: 'approved' }, { fromCache: true })
  own.cb(snap(undefined)); expect(next).toHaveBeenLastCalledWith(null, {})
  const all = listeners.get(JSON.stringify(['access', ['requestedAt', 'desc']]))
  all.cb({ docs: [{ id: 'u', data: () => ({ status: 'pending' }) }] })
  expect(list).toHaveBeenCalledWith([{ uid: 'u', status: 'pending' }])
  off(); offList(); expect(listeners.size).toBe(0)
})
