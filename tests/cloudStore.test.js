import { describe, expect, it, vi } from 'vitest'
import { createCloudStore } from '../src/lib/cloudStore'
import { tripToCloud } from '../src/lib/cloudTrip'
import { defaultTrip, sanitizeV3 } from '../src/lib/storage'
function setup(existing = {}) {
  const batches = []
  const commit = vi.fn(async ops => { batches.push(ops) })
  const f = {
    doc: (...args) => args.filter(arg => typeof arg === 'string').join('/'),
    collection: (...args) => args.filter(arg => typeof arg === 'string').join('/'),
    where: vi.fn((...args) => args), query: vi.fn((...args) => args),
    getDocs: vi.fn(async () => ({ docs: [] })),
    getDocsFromServer: vi.fn(async path => ({ docs: (existing[path.split('/').pop()] || []).map(id => ({ id })) })),
    getDoc: vi.fn(), setDoc: vi.fn().mockResolvedValue(),
    writeBatch: () => {
      const ops = []
      const batch = { set: (path, value) => ops.push({ type: 'set', path, value }), delete: path => ops.push({ type: 'delete', path }),
        commit: () => commit(ops) }
      return batch
    },
  }
  return { store: createCloudStore(async () => ({ db: {}, firestore: f })), f, batches, commit }
}
function addExpense(data, id = 'expense') {
  data.trip.expenses.push({ id, amount: 10, currency: 'TWD', fxRate: 1, amountInBase: 10,
    fxSource: 'base', paidBy: data.trip.members[0].id, sharedWith: [data.trip.members[0].id],
    description: '', createdAt: data.trip.createdAt })
}
function mockLoad(f, data) {
  const cloud = tripToCloud(data, 'owner')
  f.getDoc.mockResolvedValue({ exists: () => true, data: () => cloud.trip })
  f.getDocs.mockImplementation(async path => ({ docs: cloud[path.split('/').pop()].map(row => ({ id: row.id, data: () => row.data })) }))
}
describe('Firestore store', () => {
  it('sets owner, deletes removed docs and chunks more than 500 operations', async () => {
    const { store, batches } = setup({ members: ['removed', 'kept'], expenses: ['old-expense'] })
    const data = defaultTrip()
    data.trip.id = 'trip'
    data.trip.members = Array.from({ length: 1001 }, (_, index) => ({ id: index === 0 ? 'kept' : `m${index}`, name: `Member ${index}` }))
    await store.saveTrip(data, 'owner')
    expect(batches.map(batch => batch.length)).toEqual([500, 500, 4])
    expect(batches[0][0]).toMatchObject({ path: 'trips/trip', value: { ownerUid: 'owner', memberUids: ['owner'] } })
    expect(batches.flat().filter(op => op.type === 'delete')).toEqual([
      { type: 'delete', path: 'trips/trip/members/removed' }, { type: 'delete', path: 'trips/trip/expenses/old-expense' },
    ])
    expect(batches.flat().filter(op => op.type === 'delete').map(op => op.path)).not.toContain('trips/trip/members/kept')
  })
  it.each([499, 500])('includes the parent in the first batch with %i subdocs', async count => {
    const { store, batches } = setup()
    const data = defaultTrip()
    data.trip.members = Array.from({ length: count }, (_, index) => ({ id: `m${index}`, name: `Member ${index}` }))
    await store.saveTrip(data, 'owner')
    expect(batches.map(batch => batch.length)).toEqual(count === 499 ? [500] : [500, 1])
    expect(batches[0][0].path).toBe(`trips/${data.trip.id}`)
    expect(batches[0][1].path).toBe(`trips/${data.trip.id}/members/m0`)
  })
  it('creates a new trip atomically when parent ownership rules deny the initial subcollection reads', async () => {
    const { store, f, batches } = setup()
    const data = defaultTrip()
    f.getDocsFromServer.mockRejectedValue({ code: 'permission-denied' })
    await store.saveTrip(data, 'owner')
    expect(batches.map(batch => batch.length)).toEqual([4])
    expect(batches[0][0].path).toBe(`trips/${data.trip.id}`)
    f.getDocsFromServer.mockClear()
    await store.saveTrip(data, 'owner')
    expect(batches.at(-1)).toHaveLength(1)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
  })
  it('propagates denied writes and other server read failures without keeping a snapshot', async () => {
    const { store, f, batches, commit } = setup()
    const data = defaultTrip()
    f.getDocsFromServer.mockRejectedValueOnce({ code: 'unavailable' })
    await expect(store.saveTrip(data, 'owner')).rejects.toEqual({ code: 'unavailable' })
    expect(commit).not.toHaveBeenCalled()
    f.getDocsFromServer.mockRejectedValue({ code: 'permission-denied' })
    commit.mockRejectedValueOnce({ code: 'permission-denied' })
    await expect(store.saveTrip(data, 'owner')).rejects.toEqual({ code: 'permission-denied' })
    f.getDocsFromServer.mockClear().mockResolvedValue({ docs: [] })
    await store.saveTrip(data, 'owner')
    expect(f.getDocsFromServer).toHaveBeenCalledTimes(2)
    expect(batches.at(-1)).toHaveLength(4)
  })
  it('only writes changed or new rows and deletes removed rows using the successful save snapshot', async () => {
    const { store, f, batches } = setup()
    const data = defaultTrip()
    addExpense(data)
    addExpense(data, 'removed-expense')
    await store.saveTrip(data, 'owner')
    expect(f.getDocsFromServer).toHaveBeenCalledTimes(2)
    f.getDocsFromServer.mockClear()
    await store.saveTrip(data, 'owner')
    expect(batches.at(-1)).toHaveLength(1) // Parent always includes current metadata/order arrays.
    const removed = data.trip.members.pop()
    data.trip.members[0].name = 'Changed'
    data.trip.members.push({ id: 'new-member', name: 'New' })
    data.trip.expenses.pop()
    data.trip.expenses[0].description = 'Changed expense'
    addExpense(data, 'new-expense')
    await store.saveTrip(data, 'owner')
    const parent = `trips/${data.trip.id}`
    expect(batches.at(-1).map(({ type, path }) => ({ type, path }))).toEqual([
      { type: 'set', path: parent },
      { type: 'set', path: `${parent}/members/${data.trip.members[0].id}` },
      { type: 'set', path: `${parent}/members/new-member` },
      { type: 'delete', path: `${parent}/members/${removed.id}` },
      { type: 'set', path: `${parent}/expenses/expense` },
      { type: 'set', path: `${parent}/expenses/new-expense` },
      { type: 'delete', path: `${parent}/expenses/removed-expense` },
    ])
    await store.saveTrip(data, 'owner')
    expect(batches.at(-1)).toHaveLength(1)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
  })
  it('fills independent snapshots on load and fetches server ids only for an unknown trip', async () => {
    const { store, f, batches } = setup()
    const data = defaultTrip()
    addExpense(data)
    mockLoad(f, data)
    const loaded = await store.loadTrip(data.trip.id)
    await store.saveTrip(loaded, 'owner')
    expect(batches.at(-1)).toHaveLength(1)
    const other = defaultTrip()
    await store.saveTrip(other, 'owner')
    expect(f.getDocsFromServer).toHaveBeenCalledTimes(2)
    f.getDocsFromServer.mockClear()
    loaded.trip.expenses = []
    await store.saveTrip(loaded, 'owner')
    expect(batches.at(-1)).toEqual([
      expect.objectContaining({ type: 'set', path: `trips/${data.trip.id}` }),
      { type: 'delete', path: `trips/${data.trip.id}/expenses/expense` },
    ])
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
  })
  it.each([false, true])('invalidates the snapshot after a failed save (previous snapshot: %s)', async known => {
    const { store, f, batches, commit } = setup()
    const data = defaultTrip()
    if (known) await store.saveTrip(data, 'owner')
    f.getDocsFromServer.mockClear()
    // The first batch succeeds, but the second fails. The next local edit removes a
    // row from the committed first batch that was absent from the previous snapshot.
    data.trip.members = Array.from({ length: 501 }, (_, index) => ({ id: `m${index}`, name: `Member ${index}` }))
    commit.mockImplementationOnce(async ops => { batches.push(ops) }).mockRejectedValueOnce(new Error('offline'))
    await expect(store.saveTrip(data, 'owner')).rejects.toThrow('offline')
    data.trip.members.shift()
    f.getDocsFromServer.mockClear()
    f.getDocsFromServer.mockImplementation(async path => ({ docs: path.endsWith('/members') ? [{ id: 'm0' }] : [] }))
    await store.saveTrip(data, 'owner')
    expect(f.getDocsFromServer).toHaveBeenCalledTimes(2)
    const retry = batches.slice(-2).flat()
    expect(retry.filter(op => op.type === 'set')).toHaveLength(501)
    expect(retry).toContainEqual({ type: 'delete', path: `trips/${data.trip.id}/members/m0` })
    f.getDocsFromServer.mockClear()
    await store.saveTrip(data, 'owner')
    expect(batches.at(-1)).toHaveLength(1)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
  })
  it('lists only owner trips with most recently updated first', async () => {
    const { store, f } = setup()
    f.getDocs.mockResolvedValue({ docs: [{ id: 'old', data: () => ({ updatedAt: '2025' }) }, { id: 'new', data: () => ({ updatedAt: '2026' }) }] })
    expect((await store.listTrips('owner')).map(row => row.id)).toEqual(['new', 'old'])
    expect(f.where).toHaveBeenCalledWith('ownerUid', '==', 'owner')
  })
  it('loads the v3 shape and stores only the minimal user profile', async () => {
    const { store, f } = setup()
    const data = defaultTrip()
    mockLoad(f, data)
    expect(await store.loadTrip(data.trip.id)).toEqual(sanitizeV3(data))
    await store.ensureUserDoc({ uid: 'owner', displayName: undefined, email: 'a@example.com', token: 'never-store' })
    expect(f.setDoc).toHaveBeenCalledWith('users/owner', { displayName: '', email: 'a@example.com', photoURL: '', lastLoginAt: expect.any(String) }, { merge: true })
  })
})
