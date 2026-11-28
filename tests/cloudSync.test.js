import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { defaultTrip, STORAGE_KEY } from '../src/lib/storage'
import { planLogin, hasLocalContent } from '../src/lib/loginPlan'
import { useCloudSync, mirrorKey } from '../src/composable/useCloudSync'
const clone = value => JSON.parse(JSON.stringify(value))
const tick = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
const content = () => { const value = defaultTrip(); value.trip.name = 'Local'; return value }
function storage(data) {
  const map = new Map([[STORAGE_KEY, JSON.stringify(data)]])
  return { getItem: key => map.get(key) ?? null, setItem: vi.fn((key, value) => map.set(key, value)) }
}
let stop
async function setup(local, cloud = []) {
  const saved = storage(local)
  vi.stubGlobal('localStorage', saved)
  vi.stubGlobal('window', new EventTarget())
  vi.resetModules()
  const { useTrip } = await import('../src/composable/useTrip')
  const source = useTrip()
  const auth = { user: ref(null) }
  const store = {
    listTrips: vi.fn().mockResolvedValue(cloud.map(data => ({ id: data.trip.id, name: data.trip.name, updatedAt: data.trip.updatedAt }))),
    loadTrip: vi.fn(async id => clone(cloud.find(data => data.trip.id === id))),
    saveTrip: vi.fn().mockResolvedValue(), ensureUserDoc: vi.fn().mockResolvedValue(),
  }
  const sync = useCloudSync(auth, source, { store, storage: saved, delay: 10 })
  stop = sync.stop
  const original = saved.getItem(STORAGE_KEY)
  auth.user.value = { uid: 'owner' }
  await tick()
  return { source, auth, sync, saved, store, original }
}
afterEach(() => { stop?.(); stop = undefined; vi.useRealTimers(); vi.unstubAllGlobals() })

describe('pure login planning', () => {
  it('recognizes defaults by member names, independent of ids and order', () => {
    const local = defaultTrip()
    local.trip.members.reverse()
    expect(hasLocalContent(local)).toBe(false)
    local.trip.members.pop()
    expect(hasLocalContent(local)).toBe(true)
  })
  it('recognizes expense-only and named content', () => {
    const local = defaultTrip()
    local.trip.expenses.push({ id: 'expense' })
    expect(hasLocalContent(local)).toBe(true)
    expect(hasLocalContent(content())).toBe(true)
  })
  it('plans all cloud/local combinations and id conflicts', () => {
    const empty = defaultTrip(); const local = content()
    const rows = [{ id: local.trip.id, updatedAt: '2025' }, { id: 'newest', updatedAt: '2026' }]
    expect(planLogin({ local: empty, cloudTrips: [] }).type).toBe('create-empty')
    expect(planLogin({ local, cloudTrips: [] }).type).toBe('needs-upload-prompt')
    expect(planLogin({ local, cloudTrips: rows })).toEqual({ type: 'conflict-prompt', id: local.trip.id })
    expect(planLogin({ local, cloudTrips: [rows[1]] })).toEqual({ type: 'new-upload-prompt', id: 'newest' })
    expect(planLogin({ local: empty, cloudTrips: rows })).toEqual({ type: 'use-cloud', id: 'newest' })
    expect(planLogin({ local: empty, cloudTrips: rows, lastSelected: local.trip.id }).id).toBe(local.trip.id)
    expect(planLogin({ local: empty, cloudTrips: rows, lastSelected: 'deleted' }).id).toBe('newest')
  })
})

describe('migration and sync preserve the local trip', () => {
  it.each([
    ['upload', 'none'], ['overwrite', 'conflict'], ['new', 'conflict'], ['cloud', 'conflict'],
    ['new', 'different'], ['skip', 'different'],
  ])('%s with %s cloud trips never writes split-bill:v3', async (choice, kind) => {
    vi.useFakeTimers()
    const local = content()
    const remote = clone(local); remote.trip.name = 'Cloud'
    if (kind === 'different') remote.trip.id = 'different'
    const { sync, source, saved, store, auth, original } = await setup(local, kind === 'none' ? [] : [remote])
    const expected = kind === 'none' ? 'needs-upload-prompt' : kind === 'conflict' ? 'conflict-prompt' : 'new-upload-prompt'
    expect(sync.dialog.value.type).toBe(expected)
    expect(store.saveTrip).not.toHaveBeenCalled()
    await sync.choose(choice)
    source.renameTrip('Edited')
    source.addMember('New member')
    source.applyOfficialRates({ rates: { KRW: 0.024 }, fetchedAt: 'now', date: 'date' })
    await vi.advanceTimersByTimeAsync(20)
    expect(saved.getItem(STORAGE_KEY)).toBe(original)
    expect(saved.setItem.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(0)
    expect(store.saveTrip).toHaveBeenCalled()
    const id = store.saveTrip.mock.calls.at(-1)[0].trip.id
    expect(store.saveTrip.mock.calls.at(-1)[1]).toBe('owner')
    if (choice === 'new') expect(id).not.toBe(local.trip.id)
    else expect(id).toBe(choice === 'skip' ? remote.trip.id : local.trip.id)
    expect(JSON.parse(saved.getItem(mirrorKey('owner', id))).pending).toBe(false)
    auth.user.value = null
    expect(source.data.value).toEqual(local)
  })
  it.each(['upload', 'overwrite', 'new'])('uploads the current local edits when choosing %s, then restores them on sign-out', async choice => {
    vi.useFakeTimers()
    const local = content()
    const { sync, source, saved, store, auth } = await setup(local, choice === 'upload' ? [] : [clone(local)])
    source.renameTrip('Edited while deciding')
    source.addMember('Before activation')
    source.applyOfficialRates({ rates: { KRW: 0.024 }, fetchedAt: 'now', date: 'date' })
    const current = clone(source.data.value)
    const disk = saved.getItem(STORAGE_KEY)
    expect(JSON.parse(disk)).toEqual(current)
    expect(saved.getItem(mirrorKey('owner', 'local'))).toBeNull()
    await sync.choose(choice)
    await vi.advanceTimersByTimeAsync(20)
    expect(store.saveTrip.mock.calls[0][0].trip).toMatchObject({
      name: current.trip.name, members: current.trip.members, fxRates: current.trip.fxRates,
    })
    source.renameTrip('Cloud edit')
    expect(saved.getItem(STORAGE_KEY)).toBe(disk)
    auth.user.value = null
    expect(source.data.value).toEqual(current)
  })
  it('keeps local-only edits in normal storage through retry, reconnect, sign-out and reload', async () => {
    vi.useFakeTimers()
    const { sync, source, saved, store, auth } = await setup(content())
    source.renameTrip('Before choosing')
    await sync.choose('later')
    source.renameTrip('Local-only edit')
    source.addMember('Local member')
    source.applyOfficialRates({ rates: { KRW: 0.024 }, fetchedAt: 'now', date: 'date' })
    const current = clone(source.data.value)
    sync.retry()
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(20)
    expect(sync.status.value).toBe('local')
    expect(sync.dialog.value).toBeNull()
    expect(sync.activeId.value).toBe('')
    expect(store.listTrips).toHaveBeenCalledOnce()
    expect(store.saveTrip).not.toHaveBeenCalled()
    expect(saved.getItem(mirrorKey('owner', 'local'))).toBeNull()
    expect(JSON.parse(saved.getItem(STORAGE_KEY))).toEqual(current)
    auth.user.value = null
    expect(source.data.value).toEqual(current)
    vi.resetModules()
    const { useTrip } = await import('../src/composable/useTrip')
    expect(useTrip().data.value).toEqual(current)
  })
  it('can activate a cloud trip directly after choosing local only and restores the latest local edits', async () => {
    const remote = content()
    const { sync, source, saved, auth } = await setup(content(), [remote])
    await sync.choose('later')
    source.renameTrip('Latest local')
    const current = clone(source.data.value)
    await sync.selectTrip(remote.trip.id)
    expect(sync.activeId.value).toBe(remote.trip.id)
    expect(sync.status.value).toBe('synced')
    source.renameTrip('Cloud only')
    expect(JSON.parse(saved.getItem(STORAGE_KEY))).toEqual(current)
    auth.user.value = null
    expect(source.data.value).toEqual(current)
  })
  it('keeps edits local while login loads and plans against those current edits', async () => {
    const { sync, source, store, auth, saved } = await setup(defaultTrip(), [content()])
    auth.user.value = null
    let finishListing
    store.listTrips.mockImplementationOnce(() => new Promise(resolve => { finishListing = resolve }))
    auth.user.value = { uid: 'owner' }
    source.renameTrip('Edited during login')
    const current = clone(source.data.value)
    expect(sync.activeId.value).toBe('')
    expect(JSON.parse(saved.getItem(STORAGE_KEY))).toEqual(current)
    finishListing([]); await tick()
    expect(sync.dialog.value.type).toBe('needs-upload-prompt')
    expect(store.saveTrip).not.toHaveBeenCalled()
    auth.user.value = null
    expect(source.data.value).toEqual(current)
  })
  it('keeps local-only status if an earlier profile write later fails', async () => {
    const { sync, source, store, auth } = await setup(content())
    auth.user.value = null
    let rejectProfile
    store.ensureUserDoc.mockImplementationOnce(() => new Promise((resolve, reject) => { rejectProfile = reject }))
    auth.user.value = { uid: 'owner' }; await tick()
    await sync.choose('later')
    source.renameTrip('Still local')
    rejectProfile(new Error('offline')); await tick()
    expect(sync.status.value).toBe('local')
    expect(sync.error.value).toBe('')
    expect(store.saveTrip).not.toHaveBeenCalled()
  })
  it('silently creates a cloud trip for empty local data and uses most recent existing trip', async () => {
    vi.useFakeTimers()
    const first = await setup(defaultTrip())
    expect(first.sync.dialog.value).toBeNull()
    expect(first.sync.activeId.value).toBeTruthy()
    await vi.advanceTimersByTimeAsync(20)
    expect(first.store.saveTrip).toHaveBeenCalledOnce()
    first.sync.stop()
    const old = content(); old.trip.updatedAt = '2025'
    const latest = content(); latest.trip.updatedAt = '2026'
    const second = await setup(defaultTrip(), [old, latest])
    expect(second.sync.activeId.value).toBe(latest.trip.id)
    expect(second.store.saveTrip).not.toHaveBeenCalled()
  })
  it('debounces edits, keeps failed writes pending and retries without losing newer edits', async () => {
    vi.useFakeTimers()
    const { sync, source, saved, store } = await setup(defaultTrip(), [content()])
    store.saveTrip.mockRejectedValueOnce({ code: 'permission-denied' })
    source.renameTrip('one'); source.renameTrip('two')
    await vi.advanceTimersByTimeAsync(20)
    expect(store.saveTrip).toHaveBeenCalledTimes(1)
    expect(sync.status.value).toBe('error')
    expect(JSON.parse(saved.getItem(mirrorKey('owner', sync.activeId.value)))).toMatchObject({ pending: true, data: { trip: { name: 'two' } } })
    sync.retry(); await tick()
    expect(store.loadTrip).toHaveBeenCalledTimes(1) // no server read over pending edits
    expect(store.saveTrip).toHaveBeenCalledTimes(2)
    expect(sync.status.value).toBe('synced')
    expect(source.trip.value.name).toBe('two')
  })
  it('serializes writes and cannot mark a newer edit synced before its own acknowledgement', async () => {
    vi.useFakeTimers()
    const { sync, source, store, saved } = await setup(defaultTrip(), [content()])
    let acknowledge
    store.saveTrip.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve }))
    source.renameTrip('first')
    await vi.advanceTimersByTimeAsync(20)
    source.renameTrip('second')
    await vi.advanceTimersByTimeAsync(20)
    expect(store.saveTrip).toHaveBeenCalledOnce()
    expect(sync.status.value).toBe('syncing')
    acknowledge(); await tick()
    expect(store.saveTrip).toHaveBeenCalledTimes(2)
    expect(store.saveTrip.mock.calls[1][0].trip.name).toBe('second')
    expect(JSON.parse(saved.getItem(mirrorKey('owner', sync.activeId.value))).pending).toBe(false)
  })
  it('recovers pending mirror data on next login and preserves edits after sign-out', async () => {
    vi.useFakeTimers()
    const { sync, source, store, auth, saved, original } = await setup(defaultTrip(), [content()])
    const id = sync.activeId.value
    source.renameTrip('Offline edit')
    auth.user.value = null // leave before debounce flushes
    expect(saved.getItem(STORAGE_KEY)).toBe(original)
    store.saveTrip.mockRejectedValue(new Error('offline'))
    auth.user.value = { uid: 'owner' }; await tick()
    expect(sync.activeId.value).toBe(id)
    expect(source.trip.value.name).toBe('Offline edit')
    expect(JSON.parse(saved.getItem(mirrorKey('owner', id))).pending).toBe(true)
    expect(sync.status.value).toBe('error')
  })
  it('keeps local edits after sign-out and does not treat a failed empty listing as no cloud data', async () => {
    const local = content()
    const { sync, source, auth, store, saved } = await setup(local)
    await sync.choose('later')
    source.renameTrip('local-only edit')
    auth.user.value = null
    store.listTrips.mockRejectedValue(new Error('offline'))
    auth.user.value = { uid: 'owner' }; await tick()
    expect(sync.status.value).toBe('error')
    expect(store.saveTrip).not.toHaveBeenCalled()
    expect(source.trip.value.name).toBe('local-only edit')
    expect(JSON.parse(saved.getItem(STORAGE_KEY))).toEqual(source.data.value)
  })
  it('ignores stale login results after signing out', async () => {
    const { sync, source, auth, store } = await setup(defaultTrip())
    auth.user.value = null
    let resolve
    store.listTrips.mockImplementation(() => new Promise(done => { resolve = done }))
    const before = clone(source.data.value)
    auth.user.value = { uid: 'owner' }
    auth.user.value = null
    resolve([{ id: 'old-session' }]); await tick()
    expect(sync.activeId.value).toBe('')
    expect(source.data.value).toEqual(before)
    expect(sync.busy.value).toBe(false)
  })
})

describe('cloud recovery edge cases', () => {
  it('keeps in-memory edits and retries after localStorage quota failures', async () => {
    vi.useFakeTimers()
    const { sync, source, store, saved, original } = await setup(defaultTrip(), [content()])
    const normalWrite = saved.setItem.getMockImplementation()
    saved.setItem.mockImplementation(() => { throw new Error('QuotaExceededError') })
    source.renameTrip('Keep this edit')
    expect(sync.status.value).toBe('error')
    expect(source.trip.value.name).toBe('Keep this edit')
    saved.setItem.mockImplementation(normalWrite)
    sync.retry(); await tick()
    expect(store.saveTrip.mock.calls.at(-1)[0].trip.name).toBe('Keep this edit')
    expect(source.trip.value.name).toBe('Keep this edit')
    expect(sync.status.value).toBe('synced')
    expect(saved.getItem(STORAGE_KEY)).toBe(original)
  })
  it('keeps a newer edit when a trip reload finishes with an older server version', async () => {
    vi.useFakeTimers()
    const remote = content()
    const { sync, source, store } = await setup(defaultTrip(), [remote])
    let finishLoad
    store.loadTrip.mockImplementationOnce(() => new Promise(resolve => { finishLoad = resolve }))
    const loading = sync.selectTrip(remote.trip.id)
    // A previously started official-rate request may complete while a trip is loading.
    source.applyOfficialRates({ rates: { KRW: 0.027 }, fetchedAt: 'now', date: 'date' })
    finishLoad(clone(remote)); await loading
    expect(source.trip.value.fxRates.KRW.rate).toBe(0.027)
    await vi.advanceTimersByTimeAsync(20)
    expect(store.saveTrip.mock.calls.at(-1)[0].trip.fxRates.KRW.rate).toBe(0.027)
  })
  it('renders the mirror when a one-shot cloud load fails', async () => {
    const remote = content()
    const { sync, source, store } = await setup(defaultTrip(), [remote])
    store.loadTrip.mockRejectedValue(new Error('offline'))
    await sync.selectTrip(remote.trip.id)
    expect(source.data.value).toEqual(remote)
    expect(sync.status.value).toBe('error')
    expect(sync.busy.value).toBe(false)
  })
  it('remembers the selected trip and keeps cloud reset on the same id', async () => {
    vi.useFakeTimers()
    const first = content(); const second = content()
    const { sync, source, auth, store, saved, original } = await setup(defaultTrip(), [first, second])
    await sync.selectTrip(second.trip.id)
    auth.user.value = null; auth.user.value = { uid: 'owner' }; await tick()
    expect(sync.activeId.value).toBe(second.trip.id)
    source.restoreDefaults()
    expect(source.trip.value.id).toBe(second.trip.id)
    await vi.advanceTimersByTimeAsync(20)
    expect(store.saveTrip.mock.calls.at(-1)[0].trip.id).toBe(second.trip.id)
    expect(saved.getItem(STORAGE_KEY)).toBe(original)
  })
})
