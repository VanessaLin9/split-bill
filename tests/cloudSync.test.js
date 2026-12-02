import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { defaultTrip, STORAGE_KEY } from '../src/lib/storage'
import { tripToCloud, cloudToTrip } from '../src/lib/cloudTrip'
import { planLogin, hasLocalContent } from '../src/lib/loginPlan'
import { useCloudSync } from '../src/composable/useCloudSync'
const clone = value => JSON.parse(JSON.stringify(value))
const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }
const content = () => { const data = defaultTrip(); data.trip.name = 'Local'; return data }
function memory(initial = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: key => map.get(key) ?? null, setItem: vi.fn((key, value) => map.set(key, value)), removeItem: key => map.delete(key) }
}
let stop
async function setup({ local = defaultTrip(), remote = [], hash = '', configured = true, pending, signedIn = true, listMetadata = {} } = {}) {
  const storage = memory({ [STORAGE_KEY]: JSON.stringify(local) }), session = memory(pending ? { 'split-bill:pending-join': JSON.stringify(pending) } : {})
  vi.stubGlobal('localStorage', storage); vi.stubGlobal('window', new EventTarget())
  vi.resetModules()
  const { useTrip } = await import('../src/composable/useTrip'), source = useTrip()
  const auth = { user: ref(null), configured }, snapshots = new Map(), subscriptions = new Map()
  for (const data of remote) {
    const cloud = tripToCloud(data, 'o')
    snapshots.set(cloud.id, { ...cloud, data: cloudToTrip(cloud), people: [], metadata: {} })
  }
  const rows = () => [...snapshots.values()].map(s => ({ id: s.id, ...s.trip }))
  let emitList, listError
  const stops = []
  const store = {
    subscribeTrips: vi.fn((uid, cb, err) => { emitList = cb; listError = err; queueMicrotask(() => cb(rows(), listMetadata)); const off = vi.fn(); stops.push(off); return off }),
    subscribeTrip: vi.fn((id, cb, err) => {
      subscriptions.set(id, { cb, err }); queueMicrotask(() => { if (snapshots.has(id)) cb(clone(snapshots.get(id))) })
      const off = vi.fn(() => subscriptions.delete(id)); stops.push(off); return off
    }),
    createTrip: vi.fn((data, user) => {
      const cloud = tripToCloud(data, user.uid); snapshots.set(cloud.id, { ...cloud, data: cloudToTrip(cloud), people: [], metadata: { hasPendingWrites: true } }); return Promise.resolve()
    }),
    saveChanges: vi.fn().mockResolvedValue(), ensurePerson: vi.fn().mockResolvedValue(), ensureUserDoc: vi.fn().mockResolvedValue(),
    claimMember: vi.fn().mockResolvedValue(), unclaimMember: vi.fn().mockResolvedValue(),
    getTrip: vi.fn(async id => snapshots.get(id)?.trip || null),
    getInvite: vi.fn().mockResolvedValue({ tripName: 'Shared trip', role: 'viewer', revoked: false }),
    joinTrip: vi.fn().mockResolvedValue(), leaveTrip: vi.fn().mockResolvedValue(), deleteTrip: vi.fn().mockResolvedValue(),
    loadTrip: vi.fn(async id => clone(snapshots.get(id))),
  }
  const history = { replaceState: vi.fn() }
  const sync = useCloudSync(auth, source, { store, storage, session, location: { hash, pathname: '/split-bill/', search: '' }, history })
  stop = sync.stop
  if (signedIn) auth.user.value = { uid: 'o', displayName: 'Owner' }
  await tick()
  const emit = (id, change = {}) => {
    const value = { ...clone(snapshots.get(id)), ...change }; snapshots.set(id, value); subscriptions.get(id)?.cb(value)
  }
  return { sync, source, auth, store, storage, session, history, snapshots, subscriptions, emit, stops,
    emitList: (value, metadata) => emitList(value, metadata), listError: value => listError(value) }
}
afterEach(() => { stop?.(); stop = undefined; vi.unstubAllGlobals() })

describe('login planning and local isolation', () => {
  it('recognizes default names independent of order and all migration plans', () => {
    const empty = defaultTrip(), local = content(); empty.trip.members.reverse()
    expect(hasLocalContent(empty)).toBe(false)
    empty.trip.members.pop(); expect(hasLocalContent(empty)).toBe(true)
    expect(planLogin({ local, cloudTrips: [] }).type).toBe('needs-upload-prompt')
    expect(planLogin({ local: defaultTrip(), cloudTrips: [] }).type).toBe('create-empty')
    const rows = [{ id: local.trip.id, ownerUid: 'o', updatedAt: '2025' }, { id: 'new', updatedAt: '2026' }]
    expect(planLogin({ local, cloudTrips: rows, uid: 'o' })).toEqual({ type: 'conflict-prompt', id: local.trip.id, canOverwrite: true })
    expect(planLogin({ local, cloudTrips: rows, uid: 'other' }).canOverwrite).toBe(false)
    expect(planLogin({ local, cloudTrips: [rows[1]] }).type).toBe('new-upload-prompt')
    expect(planLogin({ local: defaultTrip(), cloudTrips: rows, lastSelected: local.trip.id }).id).toBe(local.trip.id)
  })
  it.each(['upload', 'new', 'cloud', 'overwrite', 'skip'])('preserves local storage and restores local data after %s', async choice => {
    const local = content(), remote = clone(local); remote.trip.name = 'Remote'
    const s = await setup({ local, remote: choice === 'upload' ? [] : [remote] })
    const original = s.storage.getItem(STORAGE_KEY)
    await s.sync.choose(choice)
    if (['upload', 'new', 'overwrite'].includes(choice)) await s.sync.choose('confirm-upload', 'TWD')
    await tick()
    s.source.renameTrip('Cloud edit'); s.source.addMember('New'); await tick()
    expect(s.storage.getItem(STORAGE_KEY)).toBe(original)
    expect(s.storage.setItem.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(0)
    expect(s.store.saveChanges).toHaveBeenCalled()
    s.auth.user.value = null; expect(s.source.data.value).toEqual(local)
  })
  it('keeps local-only edits and uploads the current local version later', async () => {
    const s = await setup({ local: content() })
    await s.sync.choose('later'); s.source.renameTrip('Latest local')
    expect(JSON.parse(s.storage.getItem(STORAGE_KEY)).trip.name).toBe('Latest local')
    s.sync.retry(); expect(s.sync.status.value).toBe('local')
    await s.sync.uploadLocal()
    expect(s.sync.dialog.value.type).toBe('upload-currency')
    expect(s.store.createTrip).not.toHaveBeenCalled()
    await s.sync.choose('confirm-upload', 'TWD'); await tick()
    expect(s.store.createTrip.mock.calls[0][0].trip.name).toBe('Latest local')
    s.auth.user.value = null; expect(s.source.trip.value.name).toBe('Latest local')
  })
  it('does not create an empty trip from an empty cache before the server list arrives', async () => {
    const s = await setup({ listMetadata: { fromCache: true } })
    expect(s.store.createTrip).not.toHaveBeenCalled(); expect(s.sync.dialog.value).toBeNull()
    const data = content(), cloud = tripToCloud(data, 'o')
    s.snapshots.set(cloud.id, { ...cloud, data: cloudToTrip(cloud), people: [], metadata: {} })
    s.emitList([{ ...cloud.trip, id: cloud.id }], { fromCache: false }); await tick()
    expect(s.sync.activeId.value).toBe(cloud.id); expect(s.store.createTrip).not.toHaveBeenCalled()
  })
  it('can retry an initial trip-list listener error without treating it as an empty account', async () => {
    const s = await setup({ listMetadata: { fromCache: true } })
    s.listError({ code: 'unavailable' }); expect(s.sync.status.value).toBe('error')
    s.sync.retry(); await tick(); expect(s.store.subscribeTrips).toHaveBeenCalledTimes(2)
    expect(s.store.createTrip).not.toHaveBeenCalled()
  })
  it('blocks overwriting a shared same-id trip in both plan and action', async () => {
    const local = content(), s = await setup({ local, remote: [local], signedIn: false })
    const snapshot = s.snapshots.get(local.trip.id); snapshot.trip.ownerUid = 'other'
    snapshot.trip.roles = { o: 'viewer' }; snapshot.trip.memberUids.push('other')
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.dialog.value.canOverwrite).toBe(false)
    await s.sync.choose('overwrite'); expect(s.store.saveChanges).not.toHaveBeenCalled()
  })
})

describe('upload currency confirmation', () => {
  function currencyData() {
    const data = content(), a = data.trip.members[0].id
    data.trip.fxRates = { KRW: { rate: 0.025, source: 'official' } }
    data.trip.expenses = [
      { id: 'won', description: '', amount: 15000, currency: 'KRW', fxRate: 0.024, fxSource: 'manual', amountInBase: 360, paidBy: a, sharedWith: [a], createdAt: data.trip.createdAt },
      { id: 'unknown', description: '', amount: 10000, currency: 'TWD', currencyAssumed: true, fxRate: 1, fxSource: 'base', amountInBase: 10000, paidBy: a, sharedWith: [a], createdAt: data.trip.createdAt },
    ]
    return data
  }
  it.each([
    ['needs-upload-prompt', 'upload'], ['new-upload-prompt', 'new'],
    ['conflict-prompt', 'new'], ['conflict-prompt', 'overwrite'], ['manual', 'manual'],
  ])('gates %s / %s and resolves only the uploaded copy', async (type, choice) => {
    const local = currencyData()
    const remote = type === 'conflict-prompt' ? clone(local) : content()
    const s = await setup({ local, remote: ['needs-upload-prompt', 'manual'].includes(type) ? [] : [remote] })
    const stored = s.storage.getItem(STORAGE_KEY), before = s.source.getLocalTrip()
    if (choice === 'manual') { await s.sync.choose('later'); await s.sync.uploadLocal() }
    else { expect(s.sync.dialog.value.type).toBe(type); await s.sync.choose(choice) }
    expect(s.sync.dialog.value.type).toBe('upload-currency')
    expect(s.store.createTrip).not.toHaveBeenCalled(); expect(s.store.saveChanges).not.toHaveBeenCalled()
    await s.sync.choose('confirm-upload', 'USD')
    expect(s.sync.dialog.value.type).toBe('upload-currency')
    expect(s.store.createTrip).not.toHaveBeenCalled(); expect(s.store.saveChanges).not.toHaveBeenCalled()
    await s.sync.choose('confirm-upload', 'KRW'); await tick()
    const uploaded = choice === 'overwrite' ? s.store.saveChanges.mock.calls[0][1] : s.store.createTrip.mock.calls[0][0]
    expect(uploaded.trip.baseCurrency).toBe('TWD')
    expect(uploaded.trip.expenses[0]).toEqual(local.trip.expenses[0])
    expect(uploaded.trip.expenses[1]).toMatchObject({ currency: 'KRW', fxRate: 0.025, fxSource: 'official', amountInBase: 250 })
    expect(uploaded.trip.expenses[1]).not.toHaveProperty('currencyAssumed')
    const cloud = tripToCloud(uploaded, 'o'), loaded = cloudToTrip(cloud)
    expect(cloud.expenses[0].data).toMatchObject({ currency: 'KRW', amount: 15000, fxRate: 0.024, amountInBase: 360 })
    expect(loaded.trip.expenses.find(e => e.id === 'won')).toEqual(local.trip.expenses[0])
    expect(loaded.trip.expenses.find(e => e.id === 'unknown')).not.toHaveProperty('currencyAssumed')
    expect(s.storage.getItem(STORAGE_KEY)).toBe(stored)
    expect(s.source.getLocalTrip()).toEqual(before)
    s.auth.user.value = null; expect(s.source.data.value).toEqual(before)
  })
  it.each(['later', 'cloud', 'skip'])('does not prompt for non-upload choice %s', async choice => {
    const local = currencyData(), remote = content()
    const s = await setup({ local, remote: choice === 'later' ? [] : [remote] })
    await s.sync.choose(choice); await tick()
    expect(s.sync.dialog.value).toBeNull(); expect(s.store.createTrip).not.toHaveBeenCalled()
    expect(s.store.saveChanges).not.toHaveBeenCalled()
  })
  it('goes back without writing and cancels the manual step', async () => {
    const s = await setup({ local: currencyData() })
    const plan = clone(s.sync.dialog.value), before = s.source.getLocalTrip()
    await s.sync.choose('upload'); await s.sync.choose('cancel')
    expect(s.sync.dialog.value).toEqual(plan)
    await s.sync.choose('later'); await s.sync.uploadLocal(); await s.sync.choose('cancel')
    expect(s.sync.dialog.value).toBeNull(); expect(s.source.getLocalTrip()).toEqual(before)
    expect(s.store.createTrip).not.toHaveBeenCalled(); expect(s.store.saveChanges).not.toHaveBeenCalled()
  })
  it('creates an empty new trip without the currency step', async () => {
    const s = await setup({ local: content() })
    await s.sync.choose('later'); await s.sync.newTrip(); await tick()
    expect(s.store.createTrip).toHaveBeenCalledOnce(); expect(s.sync.dialog.value).toBeNull()
  })
})

describe('live subscriptions and queued edits', () => {
  it('shows remote changes live and diffs each edit against the latest assembled data', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    const data = clone(s.source.data.value); data.trip.name = 'Remote edit'
    s.emit(id, { data }); expect(s.source.trip.value.name).toBe('Remote edit')
    s.source.addMember('Added'); await tick()
    const [prev, next, role, user] = s.store.saveChanges.mock.calls[0]
    expect(prev.trip.name).toBe('Remote edit'); expect(next.trip.members).toHaveLength(4)
    expect(role).toBe('owner'); expect(user.uid).toBe('o')
    expect(s.sync.status.value).toBe('syncing')
  })
  it('waits for an uncached trip instead of treating a cache miss as deletion', async () => {
    const remote = content(), s = await setup({ remote: [remote] })
    await s.sync.selectTrip('uncached')
    const listener = s.subscriptions.get('uncached')
    listener.cb({ id: 'uncached', missing: true, metadata: { fromCache: true } })
    expect(s.sync.activeId.value).toBe('uncached'); expect(s.sync.banner.value).toBe('')
    expect(s.sync.status.value).toBe('syncing')
    vi.stubGlobal('navigator', { onLine: false })
    listener.cb({ id: 'uncached', missing: true, metadata: { fromCache: true } })
    expect(s.sync.status.value).toBe('offline'); expect(s.sync.busy.value).toBe(false)
  })
  it('uses snapshot metadata for pending writes/offline and surfaces rejections', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    s.emit(id, { metadata: { hasPendingWrites: true } }); expect(s.sync.status.value).toBe('syncing')
    s.emit(id, { metadata: { hasPendingWrites: false } }); expect(s.sync.status.value).toBe('synced')
    vi.stubGlobal('navigator', { onLine: false })
    s.emit(id, { metadata: { fromCache: true } }); expect(s.sync.status.value).toBe('offline')
    vi.stubGlobal('navigator', { onLine: true })
    s.subscriptions.get(id).err({ code: 'unavailable' }); expect(s.sync.status.value).toBe('offline')
    s.store.saveChanges.mockRejectedValueOnce({ code: 'permission-denied' })
    s.source.renameTrip('Denied'); await tick()
    expect(s.sync.status.value).toBe('error'); expect(s.sync.error.value).toBe('permission-denied')
  })
  it('does not wait for server acks or lose edits when other listeners emit intermediate snapshots', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    s.store.saveChanges.mockReturnValue(new Promise(() => {}))
    s.source.renameTrip('One'); s.source.addMember('Two')
    expect(s.store.saveChanges).toHaveBeenCalledTimes(2)
    const optimistic = clone(s.source.data.value)
    s.emit(id, { metadata: { hasPendingWrites: true } })
    expect(s.source.trip.value.name).toBe('One'); expect(s.source.members.value).toHaveLength(4)
    s.emit(id, { data: optimistic, metadata: { hasPendingWrites: true } })
    s.emit(id, { data: optimistic, metadata: { hasPendingWrites: false } })
    expect(s.sync.status.value).toBe('synced')
  })
  it('does not mask later remote rows when Firestore returns fields in another key order', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    s.store.saveChanges.mockReturnValue(new Promise(() => {}))
    s.source.addMember('Added')
    const echoed = clone(s.source.data.value)
    echoed.trip.members = echoed.trip.members.map(row => Object.fromEntries(Object.entries(row).reverse()))
    s.emit(id, { data: echoed, metadata: { hasPendingWrites: true } })
    echoed.trip.members.at(-1).name = 'Remote rename'
    s.emit(id, { data: echoed, metadata: {} })
    expect(s.source.members.value.at(-1).name).toBe('Remote rename')
  })
  it('does not discard a newer edit when an older queued write is rejected', async () => {
    const remote = content(), s = await setup({ remote: [remote] })
    let reject
    s.store.saveChanges.mockImplementationOnce(() => new Promise((_, no) => { reject = no }))
      .mockReturnValue(new Promise(() => {}))
    s.source.renameTrip('Rejected'); s.source.renameTrip('Newer')
    reject({ code: 'permission-denied' }); await tick()
    expect(s.source.trip.value.name).toBe('Newer'); expect(s.sync.status.value).toBe('error')
  })
  it('disables all mutators for a viewer and reflects live promotion', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    const trip = { ...s.snapshots.get(id).trip, ownerUid: 'other', roles: { o: 'viewer' } }
    s.emit(id, { trip }); expect(s.sync.role.value).toBe('viewer'); expect(s.source.readOnly.value).toBe(true)
    const before = clone(s.source.data.value)
    expect(s.source.renameTrip('No')).toBe(false); expect(s.source.addMember('No')).toBe(false)
    expect(s.source.removeMember(s.source.members.value[0].id)).toBe(false)
    expect(s.source.addExpense({})).toBe(false); expect(s.source.updateExpense('x', {})).toBe(false); expect(s.source.removeExpense('x')).toBe(false)
    expect(s.source.restoreDefaults()).toBe(false); expect(s.source.applyOfficialRates({ rates: {} })).toBe(false)
    expect(s.source.data.value).toEqual(before); expect(s.store.saveChanges).not.toHaveBeenCalled()
    s.emit(id, { trip: { ...trip, roles: { o: 'editor' } } })
    expect(s.source.addMember('Yes')).toBe(true)
  })
  it.each(['membership', 'permission', 'deleted', 'list'])('falls back with a banner on %s', async kind => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    if (kind === 'membership') s.emit(id, { trip: { ...s.snapshots.get(id).trip, memberUids: [] } })
    if (kind === 'permission') s.subscriptions.get(id).err({ code: 'permission-denied' })
    if (kind === 'deleted') s.subscriptions.get(id).cb(null)
    if (kind === 'list') s.emitList([])
    expect(s.sync.activeId.value).toBe(''); expect(s.sync.banner.value).toBeTruthy()
    expect(s.sync.status.value).toBe('local'); expect(s.source.readOnly.value).toBe(false)
  })
  it('falls back to another trip, remembers selection and cleans listeners on switch/logout', async () => {
    const a = content(), b = content(), s = await setup({ remote: [a, b] })
    await s.sync.selectTrip(b.trip.id); await tick()
    expect(s.subscriptions.has(a.trip.id)).toBe(false)
    expect(s.storage.getItem('split-bill:cloud-selected:o')).toBe(b.trip.id)
    s.subscriptions.get(b.trip.id).cb(null); await tick()
    expect(s.sync.activeId.value).toBe(a.trip.id)
    s.auth.user.value = null
    expect(s.subscriptions.size).toBe(0); expect(s.stops.every(fn => fn.mock.calls.length)).toBe(true)
  })
  it('supports explicit leave/delete and rejects owner leave/viewer delete', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    await s.sync.leave(); expect(s.store.leaveTrip).not.toHaveBeenCalled()
    s.emit(id, { trip: { ...s.snapshots.get(id).trip, ownerUid: 'other' } })
    await s.sync.deleteActiveTrip(); expect(s.store.deleteTrip).not.toHaveBeenCalled()
    await s.sync.leave(); expect(s.store.leaveTrip).toHaveBeenCalledWith(id, expect.objectContaining({ uid: 'o' }))
    expect(s.sync.activeId.value).toBe('')
    s.sync.stop()
    const owner = await setup({ remote: [remote] }); await owner.sync.deleteActiveTrip()
    expect(owner.store.deleteTrip).toHaveBeenCalledWith(id); expect(owner.sync.activeId.value).toBe('')
  })
  it('lets viewers claim/unclaim directly, derives claims from snapshots, and resets on switching/logout', async () => {
    const remote = content(), other = content(), s = await setup({ remote: [remote, other] }), id = remote.trip.id
    await s.sync.selectTrip(id); await tick()
    const trip = { ...s.snapshots.get(id).trip, ownerUid: 'owner', roles: { o: 'viewer' } }
    s.emit(id, { trip })
    const memberId = s.source.members.value[0].id
    expect(s.source.readOnly.value).toBe(true)
    await s.sync.claimMember(memberId)
    expect(s.store.claimMember).toHaveBeenCalledWith(id, memberId, s.auth.user.value)
    expect(s.store.saveChanges).not.toHaveBeenCalled()
    const data = clone(s.source.data.value)
    data.trip.members[0].claimedBy = 'o'; data.trip.members[1].claimedBy = 'other'
    s.emit(id, { data })
    expect(s.sync.claims.value).toEqual({ o: memberId, other: data.trip.members[1].id })
    expect(s.sync.myClaimId.value).toBe(memberId)
    await s.sync.unclaimMember('other'); expect(s.store.unclaimMember).not.toHaveBeenCalled()
    await s.sync.unclaimMember('o'); expect(s.store.unclaimMember).toHaveBeenCalledWith(id, 'o')
    const unclaimed = clone(data); delete unclaimed.trip.members[0].claimedBy; s.emit(id, { data: unclaimed })
    expect(s.sync.myClaimId.value).toBe('')
    await s.sync.selectTrip(other.trip.id); expect(s.sync.claims.value).toEqual({})
    s.auth.user.value = null
    expect(s.sync.claims.value).toEqual({}); expect(s.sync.myClaimId.value).toBe('')
  })
  it('allows an owner to clear anyone and surfaces claim/unclaim failures in error/banner', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    await s.sync.unclaimMember('other')
    expect(s.store.unclaimMember).toHaveBeenCalledWith(id, 'other')
    s.store.claimMember.mockRejectedValue({ code: 'permission-denied' })
    expect(await s.sync.claimMember(s.source.members.value[0].id)).toBe(false)
    expect(s.sync.status.value).toBe('error'); expect(s.sync.error.value).toBe('permission-denied')
    expect(s.sync.banner.value).toBe('claimFailed')
    s.store.unclaimMember.mockRejectedValue({ code: 'unavailable' })
    await s.sync.unclaimMember('o'); expect(s.sync.error.value).toBe('unavailable')
    s.store.unclaimMember.mockResolvedValue()
    await s.sync.unclaimMember('o'); expect(s.sync.banner.value).toBe(''); expect(s.sync.error.value).toBe('')
  })
  it('preserves live claims and unclaims through pending member edits', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    s.store.saveChanges.mockReturnValue(new Promise(() => {}))
    s.source.members.value[0].name = 'Pending rename'
    s.source.renameTrip('Trigger save')
    const data = clone(s.snapshots.get(id).data)
    data.trip.members[0].claimedBy = 'o'; s.emit(id, { data })
    expect(s.source.members.value[0]).toMatchObject({ name: 'Pending rename', claimedBy: 'o' })
    expect(s.sync.myClaimId.value).toBe(data.trip.members[0].id)
    const unclaimed = clone(data); delete unclaimed.trip.members[0].claimedBy; s.emit(id, { data: unclaimed })
    expect(s.source.members.value[0].name).toBe('Pending rename')
    expect(s.source.members.value[0]).not.toHaveProperty('claimedBy')
    expect(s.sync.myClaimId.value).toBe('')
  })
  it('ignores delayed claim failures after changing trips or logging out', async () => {
    const a = content(), b = content(), s = await setup({ remote: [a, b] })
    let reject
    s.store.claimMember.mockImplementation(() => new Promise((_, no) => { reject = no }))
    const claiming = s.sync.claimMember('m')
    await s.sync.selectTrip(b.trip.id); await tick()
    reject({ code: 'permission-denied' }); await claiming
    expect(s.sync.error.value).toBe(''); expect(s.sync.banner.value).toBe('')
    s.auth.user.value = null
    await s.sync.claimMember('m'); await s.sync.unclaimMember('o')
    expect(s.store.claimMember).toHaveBeenCalledTimes(1); expect(s.store.unclaimMember).not.toHaveBeenCalled()
  })
})

describe('pending join and redirect recovery', () => {
  const token = 'a'.repeat(43), hash = `#join=shared.${token}`
  it('explains missing configuration without initializing cloud', async () => {
    const s = await setup({ hash, configured: false, signedIn: false })
    expect(s.sync.join.value.state).toBe('unconfigured')
    expect(s.store.subscribeTrips).not.toHaveBeenCalled()
    expect(s.history.replaceState).toHaveBeenCalledWith(null, '', '/split-bill/')
  })
  it('persists a logged-out invitation, skips upload prompt and joins after confirmation', async () => {
    const local = content(), s = await setup({ hash, local, signedIn: false })
    expect(s.sync.join.value.state).toBe('logged-out')
    expect(JSON.parse(s.session.getItem('split-bill:pending-join'))).toEqual({ tripId: 'shared', token })
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.join.value).toMatchObject({ state: 'confirm', tripName: 'Shared trip', role: 'viewer' })
    expect(s.sync.dialog.value).toBeNull(); expect(s.store.createTrip).not.toHaveBeenCalled()
    await s.sync.confirmJoin(); await tick()
    expect(s.store.joinTrip).toHaveBeenCalledWith('shared', token, { uid: 'o' })
    expect(s.sync.activeId.value).toBe('shared'); expect(s.sync.join.value).toBeNull()
    expect(s.session.getItem('split-bill:pending-join')).toBeNull()
    expect(JSON.parse(s.storage.getItem(STORAGE_KEY))).toEqual(local)
  })
  it('recovers the invitation from sessionStorage after redirect', async () => {
    const s = await setup({ pending: { tripId: 'shared', token }, local: content() })
    expect(s.sync.join.value.state).toBe('confirm'); expect(s.sync.dialog.value).toBeNull()
  })
  it.each([['cloud/link-expired', 'expired'], ['cloud/invalid-link', 'invalid'], ['permission-denied', 'denied'], ['unavailable', 'offline']])('shows %s correctly', async (code, state) => {
    const s = await setup({ hash, signedIn: false })
    s.store.getInvite.mockRejectedValue({ code }); s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.join.value.state).toBe(state); expect(s.store.joinTrip).not.toHaveBeenCalled()
  })
  it('handles expired pending links after login and an expiry during confirmation', async () => {
    const s = await setup({ pending: { tripId: 'shared', token }, signedIn: false })
    s.store.getInvite.mockRejectedValueOnce(new Error('cloud/link-expired'))
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.join.value.state).toBe('expired')
    await s.sync.confirmJoin(); expect(s.store.joinTrip).not.toHaveBeenCalled()
    await s.sync.retryJoin(); expect(s.sync.join.value.state).toBe('confirm')
    s.store.joinTrip.mockRejectedValueOnce(new Error('cloud/link-expired'))
    await s.sync.confirmJoin(); expect(s.sync.join.value.state).toBe('expired')
    s.sync.closeJoin(); expect(s.sync.join.value).toBeNull()
    expect(s.session.getItem('split-bill:pending-join')).toBeNull()
  })
  it('opens an existing membership even with a revoked invite and ignores stale auth results', async () => {
    const data = content(); data.trip.id = 'shared'
    const s = await setup({ hash, remote: [data], signedIn: false })
    s.store.getInvite.mockReturnValue(new Promise(() => {}))
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.activeId.value).toBe('shared'); expect(s.store.joinTrip).not.toHaveBeenCalled()
    s.auth.user.value = null; expect(s.source.trip.value.id).not.toBe('shared')
  })
})
