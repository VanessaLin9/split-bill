import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { defaultTrip, STORAGE_KEY } from '../src/lib/storage'
import { tripToCloud, cloudToTrip } from '../src/lib/cloudTrip'
import { planLogin, hasLocalContent } from '../src/lib/loginPlan'
import { uploadDecisionKey } from '../src/lib/uploadDecision'
import { pendingJoinKey, pendingJoinMaxAge } from '../src/lib/invite'
import { useAccess } from '../src/composable/useAccess'
import { useCloudSync } from '../src/composable/useCloudSync'
const clone = value => JSON.parse(JSON.stringify(value))
const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }
const content = () => { const data = defaultTrip(); data.trip.name = 'Local'; return data }
function memory(initial = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: key => map.get(key) ?? null, setItem: vi.fn((key, value) => map.set(key, value)), removeItem: key => map.delete(key) }
}
let stop
async function setup({ local = defaultTrip(), remote = [], hash = '', configured = true, pending, signedIn = true, listMetadata = {}, storedStorage, accessStatus, ensureError } = {}) {
  const storage = storedStorage || memory({ [STORAGE_KEY]: JSON.stringify(local), ...(pending ? { [pendingJoinKey]: JSON.stringify({ savedAt: Date.now(), ...pending }) } : {}) })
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
    joinTrip: vi.fn(async (id, token, user) => {
      if (snapshots.has(id)) return
      const data = defaultTrip(); data.trip.id = id; data.trip.name = 'Shared trip'
      const cloud = tripToCloud(data, user.uid)
      snapshots.set(id, { ...cloud, data: cloudToTrip(cloud), people: [], metadata: {} })
    }), leaveTrip: vi.fn().mockResolvedValue(), deleteTrip: vi.fn().mockResolvedValue(),
    loadTrip: vi.fn(async id => clone(snapshots.get(id))),
  }
  if (ensureError) store.ensureUserDoc.mockRejectedValue(ensureError)
  let emitAccess
  store.subscribeAccess = vi.fn((uid, next) => { emitAccess = status => next(status ? { status } : null, {}); queueMicrotask(() => emitAccess(accessStatus === 'none' ? null : accessStatus)); return vi.fn() })
  const access = accessStatus ? useAccess(auth, { store }) : undefined
  const history = { replaceState: vi.fn() }
  const onTripDeleted = vi.fn()
  const sync = useCloudSync(auth, source, { store, storage, location: { hash, pathname: '/split-bill/', search: '' }, history, access, onTripDeleted })
  stop = () => { sync.stop(); access?.stop() }
  if (signedIn) auth.user.value = { uid: 'o', displayName: 'Owner' }
  await tick()
  const emit = (id, change = {}) => {
    const value = { ...clone(snapshots.get(id)), ...change }; snapshots.set(id, value); subscriptions.get(id)?.cb(value)
  }
  return { sync, source, auth, store, storage, history, access, onTripDeleted, emitAccess: status => emitAccess(status), snapshots, subscriptions, emit, stops,
    emitList: (value, metadata) => emitList(value, metadata), listError: value => listError(value) }
}
afterEach(() => { stop?.(); stop = undefined; vi.unstubAllGlobals(); vi.useRealTimers() })

describe('login planning and local isolation', () => {
  it('recognizes default names independent of order and all migration plans', () => {
    const empty = defaultTrip(), local = content(); empty.trip.members.reverse()
    expect(hasLocalContent(empty)).toBe(false)
    empty.trip.members.pop(); expect(hasLocalContent(empty)).toBe(true)
    expect(planLogin({ local, cloudTrips: [] }).type).toBe('needs-upload-prompt')
    expect(planLogin({ local: defaultTrip(), cloudTrips: [] }).type).toBe('create-empty')
    const rows = [{ id: local.trip.id, ownerUid: 'o', updatedAt: '2025' }, { id: 'new', updatedAt: '2026' }]
    expect(planLogin({ local, cloudTrips: rows, uid: 'o' })).toEqual({ type: 'use-cloud', id: 'new' })
    expect(planLogin({ local, cloudTrips: rows, uid: 'o', manual: true })).toEqual({ type: 'conflict-prompt', id: local.trip.id, canOverwrite: true })
    expect(planLogin({ local, cloudTrips: rows, uid: 'other', manual: true }).canOverwrite).toBe(false)
    expect(planLogin({ local, cloudTrips: [rows[1]] }).type).toBe('new-upload-prompt')
    expect(planLogin({ local: defaultTrip(), cloudTrips: rows, lastSelected: local.trip.id }).id).toBe(local.trip.id)
  })
  it.each(['upload', 'new', 'cloud', 'overwrite', 'skip'])('preserves local storage and restores local data after %s', async choice => {
    const local = content(), remote = clone(local); remote.trip.name = 'Remote'
    const s = await setup({ local, remote: choice === 'upload' ? [] : [remote] })
    const original = s.storage.getItem(STORAGE_KEY)
    if (['new', 'overwrite'].includes(choice)) await s.sync.uploadLocal()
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
    await s.sync.choose('later'); s.sync.useLocal(); s.source.renameTrip('Latest local')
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
    expect(s.sync.dialog.value).toBeNull()
    await s.sync.uploadLocal()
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
    if (type === 'conflict-prompt') await s.sync.uploadLocal()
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
  it('清除全部資料仍用原旅程 id 同步成員刪除，交由 saveChanges 清理認領', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    const claimed = clone(s.source.data.value)
    claimed.trip.members[0].claimedBy = 'o'
    s.emit(id, { data: claimed })
    s.source.restoreDefaults(); await tick()
    const [previous, next, role, user] = s.store.saveChanges.mock.calls[0]
    expect(previous.trip.members[0].claimedBy).toBe('o')
    expect(next.trip.id).toBe(id)
    expect(next.trip.members.every(member => !previous.trip.members.some(old => old.id === member.id))).toBe(true)
    expect(role).toBe('owner'); expect(user.uid).toBe('o')
  })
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
  it.each(['membership', 'permission', 'deleted', 'list'])('shows a removal page state on %s', async kind => {
    vi.useFakeTimers()
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    if (kind === 'membership') s.emit(id, { trip: { ...s.snapshots.get(id).trip, memberUids: [] } })
    if (kind === 'permission') {
      for (let attempt = 0; attempt < 4; attempt++) {
        s.subscriptions.get(id).err({ code: 'permission-denied' })
        if (attempt < 3) await vi.advanceTimersByTimeAsync(1000)
      }
    }
    if (kind === 'deleted') s.subscriptions.get(id).cb(null)
    if (kind === 'list') s.emitList([])
    expect(s.sync.activeId.value).toBe(''); expect(s.sync.banner.value).toBe(''); expect(s.sync.removedTrip.value).toMatchObject({ id, name: 'Local' })
    expect(s.sync.status.value).toBe('home'); expect(s.source.readOnly.value).toBe(true)
  })
  it('waits for a trip choice after deletion and cleans listeners on switch/logout', async () => {
    const a = content(), b = content(), s = await setup({ remote: [a, b] })
    await s.sync.selectTrip(b.trip.id); await tick()
    expect(s.subscriptions.has(a.trip.id)).toBe(false)
    expect(s.storage.getItem('split-bill:cloud-selected:o')).toBe(b.trip.id)
    s.subscriptions.get(b.trip.id).cb(null); await tick()
    expect(s.sync.activeId.value).toBe(''); expect(s.sync.removedTrip.value).toMatchObject({ id: b.trip.id })
    await s.sync.selectTrip(a.trip.id); await tick()
    expect(s.sync.removedTrip.value).toBeNull()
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
  it('explains missing configuration without initializing cloud and preserves the hash for external browsers', async () => {
    const s = await setup({ hash, configured: false, signedIn: false })
    expect(s.sync.join.value.state).toBe('unconfigured')
    expect(s.store.subscribeTrips).not.toHaveBeenCalled()
    expect(s.history.replaceState).not.toHaveBeenCalled()
    expect(JSON.parse(s.storage.getItem(pendingJoinKey))).toMatchObject({ tripId: 'shared', token, savedAt: expect.any(Number) })
  })
  it('persists a logged-out invitation, skips upload prompt and automatically joins after login', async () => {
    const local = content(), s = await setup({ hash, local, signedIn: false })
    expect(s.sync.join.value.state).toBe('logged-out')
    expect(JSON.parse(s.storage.getItem(pendingJoinKey))).toMatchObject({ tripId: 'shared', token, savedAt: expect.any(Number) })
    expect(s.store.joinTrip).not.toHaveBeenCalled()
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.dialog.value).toBeNull(); expect(s.store.createTrip).not.toHaveBeenCalled()
    expect(s.store.joinTrip).toHaveBeenCalledWith('shared', token, { uid: 'o' })
    expect(s.sync.activeId.value).toBe('shared'); expect(s.sync.join.value).toBeNull()
    expect(s.storage.getItem(pendingJoinKey)).toBeNull()
    expect(JSON.parse(s.storage.getItem(STORAGE_KEY))).toEqual(local)
  })
  it('recovers the invitation from localStorage after redirect and directly joins a signed-in visitor', async () => {
    const s = await setup({ pending: { tripId: 'shared', token }, local: content() })
    expect(s.store.joinTrip).toHaveBeenCalledOnce()
    expect(s.sync.activeId.value).toBe('shared'); expect(s.sync.dialog.value).toBeNull()
    expect(s.sync.join.value).toBeNull()
  })
  it.each([['cloud/link-expired', 'expired'], ['cloud/invalid-link', 'invalid'], ['permission-denied', 'denied'], ['unavailable', 'offline']])('shows %s correctly and retries without local fallback', async (code, state) => {
    const s = await setup({ hash, signedIn: false })
    s.store.joinTrip.mockRejectedValueOnce({ code }); s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.join.value.state).toBe(state)
    expect(s.sync.status.value).toBe('home'); expect(s.source.readOnly.value).toBe(true)
    expect(s.storage.getItem(pendingJoinKey)).toBeTruthy()
    await s.sync.retryJoin(); await tick()
    expect(s.store.joinTrip).toHaveBeenCalledTimes(2)
    expect(s.sync.activeId.value).toBe('shared'); expect(s.sync.join.value).toBeNull()
  })
  it('explicit cancellation clears pending and ignores late joins after cancel or logout', async () => {
    const s = await setup({ pending: { tripId: 'shared', token }, signedIn: false })
    let finish
    s.store.joinTrip.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    s.auth.user.value = { uid: 'o' }; await tick()
    s.sync.useLocal(); finish(); await tick()
    expect(s.sync.join.value).toBeNull(); expect(s.sync.activeId.value).toBe('')
    expect(s.storage.getItem(pendingJoinKey)).toBeNull(); expect(s.sync.status.value).toBe('local')
    s.sync.stop()
    const other = await setup({ hash, signedIn: false })
    other.store.joinTrip.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    other.auth.user.value = { uid: 'o' }; await tick(); other.auth.user.value = null
    finish(); await tick()
    expect(other.sync.activeId.value).toBe(''); expect(other.store.subscribeTrip).not.toHaveBeenCalled()
    expect(other.sync.join.value.state).toBe('logged-out')
  })
  it('calls idempotent join even if a cached list claims membership with a revoked invite', async () => {
    const data = content(); data.trip.id = 'shared'
    const s = await setup({ hash, remote: [data], signedIn: false, listMetadata: { fromCache: true } })
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.activeId.value).toBe('shared'); expect(s.store.joinTrip).toHaveBeenCalledOnce()
    expect(s.store.getTrip).not.toHaveBeenCalled(); expect(s.store.getInvite).not.toHaveBeenCalled()
  })
  it('ignores expired persisted invites on a new page load', async () => {
    const s = await setup({ pending: { tripId: 'shared', token, savedAt: Date.now() - pendingJoinMaxAge }, signedIn: false })
    expect(s.sync.join.value).toBeNull(); expect(s.storage.getItem(pendingJoinKey)).toBeNull()
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.store.joinTrip).not.toHaveBeenCalled()
  })
  it('waits through stale snapshots after join and opens only when the server confirms membership (R2)', async () => {
    const s = await setup({ hash, signedIn: false })
    s.store.subscribeTrip.mockImplementation((id, cb, err) => { s.subscriptions.set(id, { cb, err }); return vi.fn() })
    s.auth.user.value = { uid: 'o' }; await tick()
    const correct = clone(s.snapshots.get('shared'))
    s.emit('shared', { trip: { ...correct.trip, memberUids: ['other'] }, metadata: { fromCache: true } })
    expect(s.sync.activeId.value).toBe('shared'); expect(s.sync.busy.value).toBe(true)
    expect(s.sync.join.value.state).toBe('joining'); expect(s.sync.banner.value).toBe('')
    s.emit('shared', correct)
    expect(s.sync.join.value).toBeNull(); expect(s.sync.status.value).toBe('synced')
  })
  it('retries permission-denied after join three times, then shows denied with a working retry', async () => {
    vi.useFakeTimers()
    const s = await setup({ hash, signedIn: false })
    s.store.subscribeTrip.mockImplementation((id, cb, err) => { s.subscriptions.set(id, { cb, err }); return vi.fn() })
    s.auth.user.value = { uid: 'o' }; await tick()
    for (let attempt = 0; attempt < 4; attempt++) {
      const listener = s.subscriptions.get('shared')
      listener.err({ code: 'permission-denied' }); listener.err({ code: 'permission-denied' })
      if (attempt < 3) { expect(s.sync.busy.value).toBe(true); await vi.advanceTimersByTimeAsync(1000) }
    }
    expect(s.store.subscribeTrip).toHaveBeenCalledTimes(4)
    expect(s.sync.join.value.state).toBe('denied'); expect(s.sync.status.value).toBe('home')
    expect(s.sync.banner.value).toBe('')
    await s.sync.retryJoin(); await tick()
    expect(s.store.joinTrip).toHaveBeenCalledTimes(2)
    s.emit('shared'); expect(s.sync.join.value).toBeNull(); expect(s.sync.activeId.value).toBe('shared')
  })
  it('automatically recovers from a transient post-join permission error', async () => {
    vi.useFakeTimers()
    const s = await setup({ hash, signedIn: false })
    s.store.subscribeTrip.mockImplementationOnce((id, cb, err) => { s.subscriptions.set(id, { cb, err }); return vi.fn() })
    s.auth.user.value = { uid: 'o' }; await tick()
    s.subscriptions.get('shared').err({ code: 'permission-denied' })
    expect(s.sync.join.value.state).toBe('joining')
    await vi.advanceTimersByTimeAsync(1000)
    expect(s.store.subscribeTrip).toHaveBeenCalledTimes(2)
    expect(s.sync.join.value).toBeNull(); expect(s.sync.activeId.value).toBe('shared')
    expect(s.sync.status.value).toBe('synced'); expect(s.sync.banner.value).toBe('')
  })
  it('keeps malformed invite links on the invite error page until explicit cancellation', async () => {
    const s = await setup({ hash: '#join=bad', signedIn: false })
    expect(s.sync.join.value.state).toBe('invalid')
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.sync.join.value.state).toBe('invalid'); expect(s.store.createTrip).not.toHaveBeenCalled()
    s.sync.useLocal(); expect(s.sync.join.value).toBeNull()
  })
  it('surfaces an offline opening failure as an invite error even after joinTrip succeeds', async () => {
    const s = await setup({ hash, signedIn: false })
    s.store.subscribeTrip.mockImplementation((id, cb, err) => { s.subscriptions.set(id, { cb, err }); return vi.fn() })
    s.auth.user.value = { uid: 'o' }; await tick()
    s.subscriptions.get('shared').err({ code: 'unavailable' })
    expect(s.sync.join.value.state).toBe('offline'); expect(s.sync.status.value).toBe('home')
  })
})

describe('cloud cache entry and removal regressions', () => {
  it('waits for a server list instead of selecting a stale non-empty cache (R1)', async () => {
    vi.useFakeTimers()
    const a = content(), b = content(), s = await setup({ remote: [a, b], listMetadata: { fromCache: true } })
    expect(s.sync.activeId.value).toBe(''); expect(s.store.subscribeTrip).not.toHaveBeenCalled()
    s.emitList([{ id: b.trip.id, ...s.snapshots.get(b.trip.id).trip }], { fromCache: false }); await tick()
    expect(s.sync.activeId.value).toBe(b.trip.id)
    s.subscriptions.get(b.trip.id).cb(null); await tick()
    expect(s.sync.status.value).toBe('home'); expect(s.sync.banner.value).toBe(''); expect(s.sync.removedTrip.value.reason).toBe('tripDeleted')
    await vi.advanceTimersByTimeAsync(8000)
    expect(s.sync.activeId.value).toBe(''); expect(s.sync.status.value).toBe('home')
  })
  it('uses a non-empty cache after eight seconds, then denied retries lead to cloud home', async () => {
    vi.useFakeTimers()
    const remote = content(), s = await setup({ remote: [remote], listMetadata: { fromCache: true } }), id = remote.trip.id
    await vi.advanceTimersByTimeAsync(7999); expect(s.sync.activeId.value).toBe('')
    await vi.advanceTimersByTimeAsync(1); expect(s.sync.activeId.value).toBe(id)
    for (let attempt = 0; attempt < 4; attempt++) {
      s.subscriptions.get(id).err({ code: 'permission-denied' })
      if (attempt < 3) await vi.advanceTimersByTimeAsync(1000)
    }
    expect(s.sync.activeId.value).toBe(''); expect(s.sync.status.value).toBe('home')
    expect(s.sync.banner.value).toBe(''); expect(s.sync.removedTrip.value.reason).toBe('tripRemoved'); expect(s.source.readOnly.value).toBe(true)
  })
  it('allows cached trips immediately offline', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const remote = content(), s = await setup({ remote: [remote], listMetadata: { fromCache: true } })
    expect(s.sync.activeId.value).toBe(remote.trip.id)
  })
  it('ignores cached removal generally and keeps listening for the server (R2)', async () => {
    const remote = content(), s = await setup({ remote: [remote] }), id = remote.trip.id
    const correct = clone(s.snapshots.get(id))
    s.emit(id, { trip: { ...correct.trip, memberUids: [] }, metadata: { fromCache: true } })
    expect(s.sync.activeId.value).toBe(id); expect(s.sync.busy.value).toBe(true); expect(s.sync.banner.value).toBe('')
    s.emit(id, correct)
    expect(s.sync.status.value).toBe('synced'); expect(s.sync.busy.value).toBe(false)
  })
  it('waits on the removal page without automatically opening another cloud trip', async () => {
    const a = content(), b = content(), s = await setup({ remote: [a, b] })
    await s.sync.selectTrip(a.trip.id); await tick()
    s.emit(a.trip.id, { trip: { ...s.snapshots.get(a.trip.id).trip, memberUids: [] } }); await tick()
    expect(s.sync.activeId.value).toBe(''); expect(s.sync.status.value).toBe('home')
    expect(s.sync.banner.value).toBe(''); expect(s.sync.removedTrip.value.reason).toBe('tripRemoved')
  })
  it('cancels list and permission retry timers on explicit local choice and stop', async () => {
    vi.useFakeTimers()
    const data = content(), s = await setup({ remote: [data], listMetadata: { fromCache: true } })
    s.sync.useLocal(); await vi.advanceTimersByTimeAsync(8000)
    expect(s.sync.status.value).toBe('local'); expect(s.store.subscribeTrip).not.toHaveBeenCalled()
    await s.sync.selectTrip(data.trip.id); await tick()
    s.subscriptions.get(data.trip.id).err({ code: 'permission-denied' }); s.sync.stop()
    await vi.advanceTimersByTimeAsync(3000); expect(s.store.subscribeTrip).toHaveBeenCalledTimes(1)
  })
})

describe('one-time local upload choice', () => {
  it.each(['uploaded', 'skipped', 'later'])('persists %s per uid and never asks again after refresh', async choice => {
    const local = content(), remote = content(), s = await setup({ local, remote: choice === 'skipped' ? [remote] : [] })
    if (choice === 'uploaded') { await s.sync.choose('upload'); await s.sync.choose('confirm-upload', 'TWD') }
    else await s.sync.choose(choice === 'skipped' ? 'skip' : 'later')
    await tick()
    expect(JSON.parse(s.storage.getItem(uploadDecisionKey('o')))).toMatchObject({ choice, localTripId: local.trip.id, decidedAt: expect.any(Number) })
    s.sync.stop()
    const refreshed = await setup({ storedStorage: s.storage, local, remote: [remote] })
    expect(refreshed.sync.dialog.value).toBeNull(); expect(refreshed.sync.activeId.value).toBe(remote.trip.id)
    refreshed.auth.user.value = { uid: 'other' }; await tick()
    expect(refreshed.sync.dialog.value.type).toBe('new-upload-prompt')
  })
  it('suppresses default data, same-id trips and invitations while keeping manual upload available', async () => {
    const local = content(), s = await setup({ local, remote: [local] })
    expect(s.sync.dialog.value).toBeNull()
    await s.sync.uploadLocal(); expect(s.sync.dialog.value.type).toBe('conflict-prompt')
    await s.sync.choose('new'); expect(s.sync.dialog.value.type).toBe('upload-currency')
    await s.sync.choose('confirm-upload', 'TWD'); await tick()
    expect(s.store.createTrip).toHaveBeenCalledOnce()
    expect(s.storage.getItem(STORAGE_KEY)).toBe(JSON.stringify(local))
    expect(planLogin({ local: defaultTrip(), cloudTrips: [{ id: 'cloud' }] }).type).toBe('use-cloud')
    expect(planLogin({ local, cloudTrips: [{ id: 'cloud' }], invite: true }).type).toBe('use-cloud')
  })
})


describe('cloud approval integration', () => {
  it.each(['none', 'pending'])('keeps %s in the stage1 cloud until a server denial and then restores local data', async accessStatus => {
    const remote = defaultTrip(); remote.trip.name = 'Remote'
    const s = await setup({ remote: [remote], accessStatus })
    expect(s.sync.activeId.value).toBe(remote.trip.id); expect(s.source.trip.value.name).toBe('Remote')
    s.listError({ code: 'permission-denied' }); await tick()
    expect(s.access.denied.value).toBe(true); expect(s.sync.activeId.value).toBe('')
    expect(s.source.trip.value.name).toBe(''); expect(s.source.readOnly.value).toBe(false)
    expect(s.sync.error.value).toBe(''); expect(s.sync.dialog.value).toBeNull()
    s.emitAccess('approved'); await tick()
    expect(s.access.denied.value).toBe(false); expect(s.sync.activeId.value).toBe(remote.trip.id)
  })
  it.each(['rejected', 'suspended'])('unsubscribes on %s and uses the existing local path', async state => {
    const remote = defaultTrip(); remote.trip.name = 'Remote'
    const s = await setup({ remote: [remote], accessStatus: 'approved' })
    const oldStops = [...s.stops]
    s.emitAccess(state); await tick()
    expect(s.sync.activeId.value).toBe(''); expect(s.source.trip.value.name).toBe('')
    for (const off of oldStops) expect(off).toHaveBeenCalled()
    expect(s.sync.dialog.value).toBeNull()
  })
  it('keeps the blocked invitation and auto-continues after approval, even after using locally', async () => {
    const token = 'a'.repeat(43), s = await setup({ hash: '#join=shared.' + token, signedIn: false, accessStatus: 'none' })
    s.store.joinTrip.mockRejectedValueOnce({ code: 'permission-denied' })
    s.auth.user.value = { uid: 'o' }; await tick()
    expect(s.access.denied.value).toBe(true); expect(s.sync.join.value.state).toBe('access')
    expect(s.storage.getItem(pendingJoinKey)).toBeTruthy(); expect(s.history.replaceState).not.toHaveBeenCalled()
    s.emitAccess('pending'); await tick(); expect(s.store.joinTrip).toHaveBeenCalledTimes(1)
    s.sync.useLocal({ preserveInvite: true }); expect(s.storage.getItem(pendingJoinKey)).toBeTruthy()
    s.emitAccess('approved'); await tick()
    expect(s.store.joinTrip).toHaveBeenCalledTimes(2)
    expect(s.sync.activeId.value).toBe('shared'); expect(s.sync.join.value).toBeNull()
    expect(s.storage.getItem(pendingJoinKey)).toBeNull()
  })
})


it('offers invite sign-in again after signing out from a blocked account', async () => {
  const s = await setup({ hash: '#join=shared.' + 'a'.repeat(43), accessStatus: 'pending', signedIn: false })
  s.store.joinTrip.mockRejectedValue({ code: 'permission-denied' })
  s.auth.user.value = { uid: 'o' }; await tick()
  expect(s.sync.join.value.state).toBe('access')
  s.auth.user.value = null; await tick()
  expect(s.sync.join.value.state).toBe('logged-out')
  expect(s.storage.getItem(pendingJoinKey)).toBeTruthy()
})


it('uses ensureUserDoc denial as the access signal and suppresses the generic sync error', async () => {
  const s = await setup({ accessStatus: 'none', ensureError: { code: 'permission-denied' } })
  expect(s.store.ensureUserDoc).toHaveBeenCalledWith(s.auth.user.value)
  expect(s.access.denied.value).toBe(true); expect(s.access.cloudUser.value).toBeNull()
  expect(s.sync.error.value).toBe(''); expect(s.sync.status.value).toBe('local')
  expect(s.sync.dialog.value).toBeNull()
})

describe('self deletion and removal routing', () => {
  it.each(['deleted', 'membership', 'list', 'permission'])('keeps self-deletion %s events out of the removal page until success, then switches and notifies once', async kind => {
    const a = content(), b = content(); a.trip.name = 'Taipei'; b.trip.name = 'Tokyo'
    const s = await setup({ remote: [a, b] }), id = a.trip.id
    await s.sync.selectTrip(id); await tick()
    const oldListener = s.subscriptions.get(id)
    let finish
    s.store.deleteTrip.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const deleting = s.sync.deleteActiveTrip()
    expect(s.sync.busy.value).toBe(true); expect(s.source.readOnly.value).toBe(true)
    await s.sync.deleteActiveTrip(); expect(s.store.deleteTrip).toHaveBeenCalledOnce()
    if (kind === 'deleted') oldListener.cb(null)
    if (kind === 'membership') s.emit(id, { trip: { ...s.snapshots.get(id).trip, memberUids: [] } })
    if (kind === 'list') s.emitList([{ id: b.trip.id, ...s.snapshots.get(b.trip.id).trip }])
    if (kind === 'permission') oldListener.err({ code: 'permission-denied' })
    expect(s.sync.removedTrip.value).toBeNull(); expect(s.sync.activeId.value).toBe(id)
    expect(s.sync.busy.value).toBe(true); expect(s.onTripDeleted).not.toHaveBeenCalled()
    finish(); expect(await deleting).toBe(true); await tick()
    expect(s.sync.activeId.value).toBe(b.trip.id); expect(s.sync.removedTrip.value).toBeNull()
    expect(s.sync.banner.value).toBe(''); expect(s.onTripDeleted).toHaveBeenCalledOnce(); expect(s.onTripDeleted).toHaveBeenCalledWith('Taipei')
    oldListener.cb(null); oldListener.err({ code: 'permission-denied' })
    expect(s.sync.activeId.value).toBe(b.trip.id); expect(s.sync.removedTrip.value).toBeNull()
  })
  it('keeps a failed deletion on the active trip with an error and no success toast', async () => {
    const a = content(), b = content(), s = await setup({ remote: [a, b] })
    const id = s.sync.activeId.value
    s.store.deleteTrip.mockRejectedValueOnce({ code: 'unavailable' })
    expect(await s.sync.deleteActiveTrip()).toBe(false)
    expect(s.sync.activeId.value).toBe(id); expect(s.sync.error.value).toBe('unavailable')
    expect(s.source.readOnly.value).toBe(false); expect(s.sync.busy.value).toBe(false)
    expect(s.onTripDeleted).not.toHaveBeenCalled(); expect(s.sync.removedTrip.value).toBeNull()
    await s.sync.deleteActiveTrip(); expect(s.onTripDeleted).toHaveBeenCalledOnce()
  })
  it('goes home after deleting the last cloud trip and ignores completions from a previous account', async () => {
    const a = content(), s = await setup({ remote: [a] })
    await s.sync.deleteActiveTrip(); expect(s.sync.status.value).toBe('home')
    expect(s.sync.removedTrip.value).toBeNull(); expect(s.onTripDeleted).toHaveBeenCalledOnce()
    await s.sync.selectTrip(a.trip.id); await tick()
    let finish
    s.store.deleteTrip.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const deleting = s.sync.deleteActiveTrip(); s.auth.user.value = null; finish(); await deleting
    expect(s.onTripDeleted).toHaveBeenCalledOnce(); expect(s.sync.status.value).toBe('local')
  })
  it('does not switch on a server-list removal, preserves its name, and clears the page only on an explicit choice', async () => {
    const a = content(), b = content(); a.trip.name = 'Removed trip'
    const s = await setup({ remote: [a, b] }); await s.sync.selectTrip(a.trip.id); await tick()
    const count = s.store.subscribeTrip.mock.calls.length
    s.emitList([{ id: b.trip.id, ...s.snapshots.get(b.trip.id).trip }]); await tick()
    expect(s.sync.removedTrip.value).toMatchObject({ id: a.trip.id, name: 'Removed trip' })
    expect(s.sync.activeId.value).toBe(''); expect(s.store.subscribeTrip).toHaveBeenCalledTimes(count)
    s.emitList([{ id: b.trip.id, ...s.snapshots.get(b.trip.id).trip }]); await tick()
    expect(s.sync.removedTrip.value).toBeTruthy()
    await s.sync.selectTrip(b.trip.id); await tick(); expect(s.sync.removedTrip.value).toBeNull()
    expect(s.sync.activeId.value).toBe(b.trip.id)
    s.subscriptions.get(b.trip.id).cb(null); s.sync.goHome()
    expect(s.sync.removedTrip.value).toBeNull(); expect(s.sync.status.value).toBe('home')
  })
  it('treats voluntary leave as a local departure even when its listener fires first', async () => {
    const a = content(), b = content(), s = await setup({ remote: [a, b] }), id = s.sync.activeId.value
    s.emit(id, { trip: { ...s.snapshots.get(id).trip, ownerUid: 'other' } })
    s.store.leaveTrip.mockImplementation(async () => s.subscriptions.get(id).cb(null))
    await s.sync.leave(); await tick()
    expect(s.sync.activeId.value).not.toBe(id); expect(s.sync.removedTrip.value).toBeNull()
    expect(s.onTripDeleted).not.toHaveBeenCalled()
  })
})

describe('cloud trip creation limits at every action', () => {
  const owned = count => Array.from({ length:count }, () => content())
  it.each([10, 12])('blocks new cloud trips and local uploads before store writes at %s owned trips', async count => {
    const s = await setup({ local:content(), remote:owned(count) })
    await s.sync.choose('skip')
    await s.sync.newTrip()
    expect(s.sync.error.value).toBe('cloud/trip-limit')
    expect(s.store.createTrip).not.toHaveBeenCalled()
    await s.sync.uploadLocal()
    expect(s.sync.dialog.value).toBeNull()
    expect(s.store.createTrip).not.toHaveBeenCalled()
  })
  it('allows overwriting an existing owned trip while at the limit', async () => {
    const remote = owned(10), s = await setup({ local:remote[0], remote })
    await s.sync.uploadLocal(); await s.sync.choose('overwrite')
    await s.sync.choose('confirm-upload', 'TWD'); await tick()
    expect(s.store.saveChanges).toHaveBeenCalled()
    expect(s.store.createTrip).not.toHaveBeenCalled()
  })
  it('allows new trips for admin and ignores joined trips in the action precheck', async () => {
    const s = await setup({ local:content(), remote:owned(10) })
    await s.sync.choose('skip')
    s.auth.user.value = { uid:'o', email:'vanessa7591@gmail.com', emailVerified:true }; await tick()
    await s.sync.newTrip(); expect(s.store.createTrip).toHaveBeenCalledOnce()
    s.store.createTrip.mockClear()
    s.emitList(Array.from({length:20}, (_, i) => ({id:`shared-${i}`, ownerUid:'friend'})))
    s.auth.user.value.emailVerified = false
    await s.sync.newTrip(); expect(s.store.createTrip).toHaveBeenCalledOnce()
  })
  it('keeps the current trip selected and shows the same limit error when server rules deny creation', async () => {
    const s = await setup({ remote:[content()] }), id = s.sync.activeId.value
    s.store.createTrip.mockRejectedValue({code:'permission-denied'})
    await s.sync.newTrip()
    expect(s.sync.error.value).toBe('cloud/trip-limit')
    expect(s.sync.activeId.value).toBe(id)
    expect(s.sync.busy.value).toBe(false)
  })
})
