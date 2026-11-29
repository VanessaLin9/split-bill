import { describe, expect, it, vi } from 'vitest'
import { createCloudStore } from '../src/lib/cloudStore'
import { defaultTrip } from '../src/lib/storage'

export function setup() {
  const batches = [], events = [], documents = new Map(), listeners = new Map()
  const doc = (...args) => args.filter(a => typeof a === 'string').join('/')
  const snap = value => ({ exists: () => value !== undefined, data: () => value, metadata: {} })
  const f = { doc, collection: doc, where: vi.fn((...args) => args), query: (...args) => args,
    arrayUnion: uid => ({ union: uid }), arrayRemove: uid => ({ remove: uid }), deleteField: () => ({ delete: true }),
    getDoc: vi.fn(async path => snap(documents.get(path))),
    getDocs: vi.fn(async path => ({ docs: [...documents].filter(([key]) => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1)
      .map(([key, value]) => ({ id: key.split('/').pop(), data: () => value })) })),
    setDoc: vi.fn().mockResolvedValue(), updateDoc: vi.fn().mockResolvedValue(),
    deleteDoc: vi.fn(async path => { events.push(['delete', path]) }),
    onSnapshot: vi.fn((path, options, cb, err) => { listeners.set(JSON.stringify(path), { cb, err, options }); return vi.fn(() => listeners.delete(JSON.stringify(path))) }),
    writeBatch: () => {
      const ops = [], batch = { commit: vi.fn(async () => { batches.push(ops); events.push(...ops) }) }
      for (const method of ['set', 'update', 'delete']) batch[method] = (...args) => ops.push([method, ...args])
      return batch
    },
  }
  f.getDocsFromServer = f.getDocs
  return { store: createCloudStore(async () => ({ db: {}, firestore: f })), f, batches, events, documents, listeners, snap }
}
const clone = value => JSON.parse(JSON.stringify(value))
const user = { uid: 'o', displayName: 'Owner', email: 'private' }
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }

describe('Firestore collaboration writes', () => {
  it('creates a parent and exact owner people profile in the same batch, chunks 500', async () => {
    const { store, batches } = setup(), data = defaultTrip()
    data.trip.members = Array.from({ length: 1000 }, (_, i) => ({ id: `m${i}`, name: `M${i}` }))
    await store.createTrip(data, user)
    expect(batches.map(b => b.length)).toEqual([500, 500, 2])
    expect(batches[0][0]).toMatchObject(['set', `trips/${data.trip.id}`, { ownerUid: 'o', memberUids: ['o'], roles: {} }])
    expect(batches[0][1]).toEqual(['set', `trips/${data.trip.id}/people/o`, { displayName: 'Owner', photoURL: '', joinedAt: expect.any(String) }])
  })
  it('diffs only changed/new/removed rows and only permitted trip fields for editors', async () => {
    const { store, batches } = setup(), prev = defaultTrip(), next = clone(prev), id = prev.trip.id
    next.trip.name = 'changed'; next.trip.ownerUid = 'forged'; next.trip.roles = { o: 'owner' }
    const removed = next.trip.members.pop(); next.trip.members[0].name = 'changed'
    await store.saveChanges(prev, next, 'editor', user)
    expect(batches.flat()).toEqual([
      ['update', `trips/${id}`, { name: 'changed', updatedAt: next.trip.updatedAt }],
      ['set', `trips/${id}/members/${next.trip.members[0].id}`, expect.objectContaining({ name: 'changed', order: 0 })],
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
    const saving = store.createTrip(data, user)
    await tick(); expect(commits).toHaveLength(3)
    commits.forEach(resolve => resolve()); await saving
  })
  it('creates exact invites and regenerates by revoking old tokens atomically', async () => {
    const { store, batches, f } = setup()
    const result = await store.createInvite('t', 'editor', 'Trip', user, ['old1', 'old2'])
    expect(batches[0]).toEqual([
      ['update', 'trips/t/invites/old1', { revoked: true }], ['update', 'trips/t/invites/old2', { revoked: true }],
      ['set', `trips/t/invites/${result.token}`, { role: 'editor', revoked: false, tripName: 'Trip', createdAt: expect.any(String), createdBy: 'o' }],
    ])
    await store.revokeInvite('t', result.token)
    expect(f.updateDoc).toHaveBeenCalledWith(`trips/t/invites/${result.token}`, { revoked: true })
  })
  it('deletes all five subcollections in chunks <=499 with trip strictly last', async () => {
    const { store, documents, batches, events } = setup()
    for (const name of ['members', 'expenses', 'people', 'joins', 'invites']) for (let i = 0; i < 501; i++) documents.set(`trips/t/${name}/${i}`, {})
    await store.deleteTrip('t')
    expect(batches.map(b => b.length)).toEqual(Array(5).fill([499, 2]).flat())
    expect(events.at(-1)).toEqual(['delete', 'trips/t']); expect(events).toHaveLength(2506)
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
    const { store, f } = setup()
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
