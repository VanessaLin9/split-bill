import { ref, watch } from 'vue'
import { defaultTrip, makeId, sanitizeV3 } from '../lib/storage'
import { cloudStore } from '../lib/cloudStore'
import { planLogin } from '../lib/loginPlan'

const clone = value => JSON.parse(JSON.stringify(value))
export const mirrorKey = (uid, id) => `split-bill:cloud:${uid}:${id}`
const catalogKey = uid => `split-bill:cloud-index:${uid}`
const selectedKey = uid => `split-bill:cloud-selected:${uid}`

export function useCloudSync(auth, source, { store = cloudStore, storage = globalThis.localStorage, delay = 600 } = {}) {
  const trips = ref([])
  const activeId = ref('')
  const status = ref('local')
  const error = ref('')
  const dialog = ref(null)
  const busy = ref(false)
  const working = new Map()
  const volatile = new Map() // Keep edits in memory when browser storage is full or unavailable.
  let epoch = 0
  let timer
  let owner
  let localOnly = false
  const read = key => { try { return JSON.parse(storage.getItem(key)) } catch { return null } }
  function put(key, value) { storage.setItem(key, JSON.stringify(value)) }
  const mirror = (uid, id) => volatile.get(mirrorKey(uid, id)) || read(mirrorKey(uid, id))
  function fail(cause) { error.value = cause.code || cause.message || String(cause); status.value = 'error' }
  function remember(data, uid) {
    const rows = read(catalogKey(uid)) || []
    const next = [{ id: data.trip.id, name: data.trip.name, updatedAt: data.trip.updatedAt }, ...rows.filter(row => row.id !== data.trip.id)]
    put(catalogKey(uid), next)
    if (owner?.uid === uid) trips.value = next
  }
  function schedule(data) {
    const key = mirrorKey(owner.uid, data.trip.id)
    const entry = { data, pending: true }
    volatile.set(key, entry)
    try {
      remember(data, owner.uid)
      put(key, entry)
      volatile.delete(key)
      status.value = globalThis.navigator?.onLine === false ? 'error' : 'syncing'
      clearTimeout(timer)
      timer = setTimeout(retryWrites, delay)
    } catch (cause) { fail(cause) }
  }
  // One serialized writer per account/trip. A newer edit cannot be marked synced by an older request.
  function flush(uid, id) {
    const key = mirrorKey(uid, id)
    if (working.has(key)) return working.get(key)
    const run = (async () => {
      try {
        let entry = mirror(uid, id)
        while (entry?.pending) {
          await store.saveTrip(entry.data, uid)
          const latest = mirror(uid, id)
          if (JSON.stringify(latest?.data) === JSON.stringify(entry.data)) {
            remember(entry.data, uid)
            put(key, { data: entry.data, pending: false })
            volatile.delete(key)
            break
          }
          entry = latest
        }
        if (owner?.uid === uid && activeId.value === id) { status.value = 'synced'; error.value = '' }
      } catch (cause) {
        if (owner?.uid === uid && !localOnly) fail(cause)
      } finally { working.delete(key) }
    })()
    working.set(key, run)
    return run
  }
  function retryWrites() {
    if (!owner || localOnly) return
    const ids = new Set((read(catalogKey(owner.uid)) || []).map(row => row.id))
    for (const [key, entry] of volatile) if (key === mirrorKey(owner.uid, entry.data.trip.id)) ids.add(entry.data.trip.id)
    for (const id of ids) if (mirror(owner.uid, id)?.pending) void flush(owner.uid, id)
  }
  function activate(data, token) {
    if (token !== epoch) return
    localOnly = false
    activeId.value = data.trip.id
    source.setCloudTrip(data, schedule)
    try { storage.setItem(selectedKey(owner.uid), data.trip.id) } catch (cause) { fail(cause); return }
    status.value = globalThis.navigator?.onLine === false ? 'error' :
      mirror(owner.uid, data.trip.id)?.pending ? 'syncing' : 'synced'
  }
  async function selectTrip(id) {
    if (!owner || busy.value) return
    const token = epoch
    const uid = owner.uid
    busy.value = true; error.value = ''
    const cached = mirror(uid, id)
    try {
      if (cached?.data) activate(sanitizeV3(cached.data), token)
      // Pending local edits take precedence over a possibly older server response.
      const remote = cached?.pending ? cached.data : await store.loadTrip(id)
      if (token !== epoch) return
      const pending = mirror(uid, id)?.pending
      const data = pending ? mirror(uid, id).data : remote
      if (!pending) put(mirrorKey(uid, id), { data, pending: false })
      activate(data, token)
      retryWrites()
    } catch (cause) { if (token === epoch) fail(cause) }
    finally { if (token === epoch) busy.value = false }
  }
  function upload(data, asNew = false) {
    const value = clone(data)
    if (asNew) {
      value.trip.id = makeId()
      value.trip.createdAt = new Date().toISOString()
    }
    value.trip.updatedAt = new Date().toISOString()
    activate(value, epoch)
    schedule(value)
  }
  async function choose(choice) {
    if (!owner || busy.value || !dialog.value) return
    const plan = dialog.value
    dialog.value = null
    if (choice === 'later') { localOnly = true; clearTimeout(timer); error.value = ''; status.value = 'local'; return }
    if (choice === 'cloud' || choice === 'skip') await selectTrip(plan.id)
    else upload(source.getLocalTrip(), choice === 'new')
  }
  async function login(user) {
    const token = ++epoch
    clearTimeout(timer)
    owner = user
    localOnly = false
    source.endCloudSession()
    trips.value = []; activeId.value = ''; dialog.value = null; error.value = ''; busy.value = false
    if (!user) { status.value = 'local'; return }
    status.value = 'loading'; busy.value = true
    void store.ensureUserDoc(user).catch(cause => { if (token === epoch && !localOnly) fail(cause) })
    let rows
    try {
      rows = await store.listTrips(user.uid)
      if (token !== epoch) return
      // Include unfinished uploads even if the server has not received their parent doc yet.
      const pending = (read(catalogKey(user.uid)) || []).filter(row => mirror(user.uid, row.id)?.pending)
      rows = [...rows, ...pending.filter(row => !rows.some(server => server.id === row.id))]
      put(catalogKey(user.uid), rows)
    } catch (cause) {
      if (token !== epoch) return
      rows = read(catalogKey(user.uid)) || []
      if (!rows.length) { fail(cause); busy.value = false; return }
      fail(cause)
    }
    if (token !== epoch) return
    trips.value = rows
    busy.value = false
    let lastSelected
    try { lastSelected = storage.getItem(selectedKey(user.uid)) } catch (cause) { fail(cause) }
    const plan = planLogin({ local: source.getLocalTrip(), cloudTrips: rows, lastSelected })
    if (plan.type === 'create-empty') upload(defaultTrip())
    else if (plan.type === 'use-cloud') await selectTrip(plan.id)
    else { dialog.value = plan; status.value = 'local' }
    retryWrites()
  }
  function newTrip() { if (owner && !busy.value && !dialog.value) upload(defaultTrip()) }
  function retry() {
    error.value = ''
    if (!owner) return
    if (localOnly) status.value = 'local'
    else if (!activeId.value && !dialog.value) startLogin(owner)
    else if (activeId.value) { status.value = 'syncing'; void selectTrip(activeId.value); retryWrites() }
  }
  function startLogin(user) {
    const token = epoch + 1
    void login(user).catch(cause => { if (token === epoch) { busy.value = false; fail(cause) } })
  }
  const unwatch = watch(auth.user, startLogin, { immediate: true, flush: 'sync' })
  const online = () => { if (owner) retry() }
  const offline = () => { if (owner && activeId.value) status.value = 'error' }
  globalThis.window?.addEventListener('online', online)
  globalThis.window?.addEventListener('offline', offline)
  function stop() {
    ++epoch; clearTimeout(timer); unwatch()
    globalThis.window?.removeEventListener('online', online)
    globalThis.window?.removeEventListener('offline', offline)
  }
  return { trips, activeId, status, error, dialog, busy, choose, selectTrip, newTrip, retry, stop }
}
