import { watch } from 'vue'
import { cloudSyncState } from './cloudSyncState'
import { defaultTrip, makeId } from '../lib/storage'
import { lazyCloudStore } from '../lib/lazyCloudStore'
import { roleOf, sameValue } from '../lib/cloudTrip'
import { planLogin } from '../lib/loginPlan'
import { resolveUploadCurrency } from '../lib/uploadCurrency'
import { capturePendingInvite, clearPendingInvite } from '../lib/invite'
import { countOwnedCloudTrips, tripLimitReached, tripLimitError } from '../lib/tripQuota'
import { isAdminUser } from '../config/admin'
import { MAX_OWNED_CLOUD_TRIPS } from '../config/limits'
import { readUploadDecision, saveUploadDecision } from '../lib/uploadDecision'

const clone = value => JSON.parse(JSON.stringify(value))
const equal = sameValue
const selectedKey = uid => `split-bill:cloud-selected:${uid}`
const editableMember = member => member && Object.fromEntries(Object.entries(member).filter(([key]) => key !== 'claimedBy'))

export function useCloudSync(auth, source, { store = lazyCloudStore, storage = globalThis.localStorage,
  location = globalThis.location, history = globalThis.history, state = cloudSyncState(auth.user), pending: capturedPending, access, onTripDeleted = () => {} } = {}) {
  const { trips, activeId, status, error, dialog, busy, role, people, tripDoc, banner, join, claimRows, claims, myClaimId, removedTrip, quotaCount } = state
  let user, epoch = 0, selection = 0, stopList, stopTrip, baseline, snapshot, listenerError = false, initialized = false, listFailed = false
  const overlays = new Map()
  let revision = 0, joinGeneration = 0
  let listTimer, retryTimer, departure = null, lastKnownTrip = null
  let pending = capturedPending === undefined ? capturePendingInvite({ storage, location }) : capturedPending
  let openingInvite = null
  if (pending) join.value = { state: auth.configured ? 'logged-out' : 'unconfigured', ...pending }
  else if (location?.hash?.startsWith('#join=')) join.value = { state: 'invalid' }
  function fail(cause) {
    if (cause.count !== undefined) quotaCount.value = cause.count
    error.value = cause.code || cause.message || String(cause); status.value = 'error'
  }
  function metaStatus(meta = {}) {
    if (status.value === 'error' && error.value) return
    status.value = meta.fromCache && (globalThis.navigator?.onLine === false || listenerError) ? 'offline' :
      meta.hasPendingWrites ? 'syncing' : 'synced'
  }
  function local() {
    clearTimeout(retryTimer); ++selection; stopTrip?.(); stopTrip = null; baseline = snapshot = null; overlays.clear()
    activeId.value = ''; tripDoc.value = null; people.value = []; claimRows.value = []; role.value = 'owner'
    source.endCloudSession(); source.setReadOnly(false); status.value = 'local'; busy.value = false
  }
  function cloudHome() {
    local()
    source.setReadOnly(true)
    status.value = 'home'
  }
  function fallback(reason, id = activeId.value) {
    // Firestore can report deletion/denial before our own write resolves.
    if (reason && departure?.id === id) { departure.lost = true; return }
    if (openingInvite) {
      const request = openingInvite
      openingInvite = null
      cloudHome()
      join.value = { ...request, state: reason === 'tripDeleted' ? 'invalid' : 'denied' }
      return
    }
    const name = lastKnownTrip?.id === id ? lastKnownTrip.name : trips.value.find(trip => trip.id === id)?.name || ''
    banner.value = ''
    trips.value = trips.value.filter(trip => trip.id !== id)
    cloudHome()
    try { storage?.removeItem(selectedKey(user.uid)) } catch { /* optional selection */ }
    if (reason) removedTrip.value = { id, name, reason }
    else if (trips.value.length) void selectTrip(trips.value[0].id)
  }
  function overlayChanges(before, next, revision) {
    for (const key of Object.keys(next.trip)) {
      if (['members', 'expenses'].includes(key)) {
        const old = new Map(before.trip[key].map(row => [row.id, row])), rows = new Map(next.trip[key].map(row => [row.id, row]))
        const comparable = row => key === 'members' ? editableMember(row) : row
        for (const id of new Set([...old.keys(), ...rows.keys()])) if (!equal(comparable(old.get(id)), comparable(rows.get(id)))) overlays.set(`${key}/${id}`, { value: rows.get(id) || null, revision })
      } else if (!equal(before.trip[key], next.trip[key])) overlays.set(key, { value: next.trip[key], revision })
    }
  }
  function applyOverlays(data) {
    const value = clone(data)
    for (const [key, entry] of overlays) {
      let desired = entry.value
      const [name, id] = key.split('/')
      const actual = id ? value.trip[name].find(row => row.id === id) || null : value.trip[name]
      // Claims come exclusively from snapshots, including while a rename is pending.
      if (name === 'members' && desired) desired = { ...editableMember(desired), ...(actual?.claimedBy ? { claimedBy: actual.claimedBy } : {}) }
      if (equal(actual, desired)) { overlays.delete(key); continue }
      if (id) {
        const index = value.trip[name].findIndex(row => row.id === id)
        if (!desired) value.trip[name] = value.trip[name].filter(row => row.id !== id)
        else if (index < 0) value.trip[name].push(desired)
        else value.trip[name][index] = desired
      } else value.trip[name] = desired
    }
    return value
  }
  function write(data) {
    if (!baseline || role.value === 'viewer') return
    const previous = clone(baseline), token = selection, account = user
    const writeRevision = ++revision
    overlayChanges(previous, data, writeRevision); baseline = clone(data)
    status.value = globalThis.navigator?.onLine === false ? 'offline' : 'syncing'; error.value = ''
    // Do not wait for server acknowledgement: Firestore queues writes in its persistent cache.
    void store.saveChanges(previous, data, role.value, account).then(() => {
      if (token !== selection) return
      // An acknowledged write must not mask a later remote value, even if listener
      // coalescing or normalization meant we never observed an identical echo.
      for (const [key, entry] of overlays) if (entry.revision === writeRevision) overlays.delete(key)
    }).catch(cause => {
      if (token !== selection) return
      for (const [key, entry] of overlays) if (entry.revision === writeRevision) overlays.delete(key)
      fail(cause)
      if (snapshot) { baseline = applyOverlays(snapshot.data); source.setCloudTrip(baseline, write) }
    })
  }
  async function selectTrip(id, { invite = null, attempt = 0 } = {}) {
    if (!user || !id) return
    if (departure) return
    removedTrip.value = null; banner.value = ''
    if (lastKnownTrip?.id !== id) lastKnownTrip = { id, name: trips.value.find(trip => trip.id === id)?.name || '' }
    clearTimeout(retryTimer)
    openingInvite = invite
    const token = ++selection, account = user
    stopTrip?.(); overlays.clear(); baseline = snapshot = null; listenerError = false
    activeId.value = id; people.value = []; claimRows.value = []; tripDoc.value = null; busy.value = true; error.value = ''; status.value = 'syncing'
    source.setReadOnly(true)
    try { storage.setItem(selectedKey(account.uid), id) } catch (cause) { fail(cause) }
    let ensured = false
    stopTrip = store.subscribeTrip(id, value => {
      if (token !== selection) return
      if (!value) { fallback('tripDeleted', id); return }
      if (value.missing) {
        status.value = globalThis.navigator?.onLine === false ? 'offline' : 'syncing'
        busy.value = status.value !== 'offline'
        return
      }
      if (!value.trip.memberUids?.includes(account.uid)) {
        if (value.metadata?.fromCache) { busy.value = true; status.value = 'syncing'; source.setReadOnly(true); return }
        fallback('tripRemoved', id); return
      }
      if (openingInvite) {
        if (value.metadata?.fromCache) { busy.value = true; status.value = 'syncing'; return }
        openingInvite = null; join.value = null
      }

      lastKnownTrip = { id, name: value.trip.name || '' }
      snapshot = value; tripDoc.value = value.trip; role.value = roleOf(value.trip, account.uid)
      claimRows.value = value.data.trip.members
      people.value = (value.trip.memberUids || []).map(uid => ({ uid, ...(value.people?.find(row => row.id === uid)?.data || {}), role: roleOf(value.trip, uid) }))
      baseline = applyOverlays(value.data)
      source.setCloudTrip(baseline, write); source.setReadOnly(role.value === 'viewer' || !!departure)
      busy.value = !!departure; metaStatus(value.metadata)
      if (!ensured) { ensured = true; void store.ensurePerson(id, account).catch(cause => { if (token === selection) fail(cause) }) }
    }, cause => {
      if (token !== selection) return
      busy.value = false; listenerError = true
      if (cause.code === 'permission-denied') {
        if (departure?.id === id) { departure.lost = true; busy.value = true; status.value = 'syncing'; return }
        // Any of the four listeners can fail; stop them as a group and retry once per attempt.
        ++selection; stopTrip?.(); clearTimeout(retryTimer); source.setReadOnly(true)
        if (attempt < 3) {
          busy.value = true; status.value = 'syncing'
          retryTimer = setTimeout(() => { void selectTrip(id, { invite: openingInvite, attempt: attempt + 1 }) }, 1000)
        } else fallback('tripRemoved', id)
      }
      else if (openingInvite) {
        const request = openingInvite; openingInvite = null
        cloudHome(); join.value = { ...request, state: joinError(cause) }
      }
      else if (snapshot) { error.value = ''; status.value = 'offline' }
      else fail(cause)
    })
  }
  async function upload(data, asNew = false) {
    if (!user || busy.value) return false
    const value = clone(data), token = epoch, account = user
    if (asNew) { value.trip.id = makeId(); value.trip.createdAt = new Date().toISOString() }
    value.trip.updatedAt = new Date().toISOString()
    if (!trips.value.some(row => row.id === value.trip.id)) {
      const count = countOwnedCloudTrips(trips.value, account.uid)
      if (tripLimitReached(count, account)) { fail(tripLimitError(count)); return false }
      busy.value = true; error.value = ''
      try {
        await store.createTrip(value, account)
        if (token !== epoch) return false
        busy.value = false
        await selectTrip(value.trip.id)
      } catch (cause) {
        if (token === epoch) {
          busy.value = false
          fail(!isAdminUser(account) && ['permission-denied', 'firestore/permission-denied'].includes(cause.code)
            ? tripLimitError(Math.max(count, MAX_OWNED_CLOUD_TRIPS)) : cause)
        }
        return false
      }
    } else {
      const existing = trips.value.find(row => row.id === value.trip.id)
      if (existing.ownerUid !== account.uid) { fail(new Error('cloud/read-only')); return }
      busy.value = true
      try {
        const previous = await store.loadTrip(value.trip.id)
        if (token !== epoch) return
        void store.saveChanges(previous, value, 'owner', account).catch(cause => { if (token === epoch) fail(cause) })
        await selectTrip(value.trip.id)
      } catch (cause) { if (token === epoch) { busy.value = false; fail(cause) } }
    }
  }
  function promptUpload(asNew, previousPlan = null) {
    if (!user || busy.value) return
    const data = source.getLocalTrip(), count = countOwnedCloudTrips(trips.value, user.uid)
    if ((asNew || !trips.value.some(row => row.id === data.trip.id)) && tripLimitReached(count, user)) { fail(tripLimitError(count)); return }
    dialog.value = { type: 'upload-currency', data: source.getLocalTrip(), asNew, previousPlan }
  }
  async function choose(choice, currency) {
    if (!user || busy.value || !dialog.value) return
    const plan = dialog.value
    if (plan.type === 'upload-currency') {
      if (choice === 'cancel') { dialog.value = plan.previousPlan; return }
      if (choice !== 'confirm-upload') return
      const resolved = resolveUploadCurrency(plan.data, currency)
      if (!resolved) return
      dialog.value = null
      saveUploadDecision(user.uid, 'uploaded', plan.data.trip.id, storage)
      await upload(resolved, plan.asNew)
      return
    }
    if (choice === 'overwrite' && !plan.canOverwrite) return
    if (['upload', 'new', 'overwrite'].includes(choice)) {
      promptUpload(choice === 'new', plan)
      return
    }
    dialog.value = null
    if (!['later', 'cloud', 'skip'].includes(choice)) return
    saveUploadDecision(user.uid, choice === 'later' ? 'later' : 'skipped', source.getLocalTrip().trip.id, storage)
    if (plan.id) await selectTrip(plan.id)
    else cloudHome()
  }
  function joinError(cause) {
    return (cause.code || cause.message) === 'cloud/link-expired' ? 'expired' :
      cause.code === 'permission-denied' ? 'denied' :
      globalThis.navigator?.onLine === false || ['unavailable', 'deadline-exceeded'].includes(cause.code) ? 'offline' : 'invalid'
  }
  function closeJoin() {
    ++joinGeneration; pending = null; openingInvite = null; join.value = null
    clearPendingInvite(storage)
    if (location?.hash?.startsWith('#join=')) history?.replaceState(null, '', `${location.pathname}${location.search || ''}`)
  }
  async function prepareJoin(token) {
    const request = pending || (join.value?.tripId ? { ...join.value } : null)
    if (!request) return
    const generation = ++joinGeneration, account = user
    dialog.value = null
    if (!auth.configured) { join.value = { ...request, state: 'unconfigured' }; return }
    if (!account) { join.value = { ...request, state: auth.user.value ? 'access' : 'logged-out' }; return }
    join.value = { ...request, state: 'joining' }
    try {
      // Always use the server-first idempotent join; list cache is never membership evidence.
      await store.joinTrip(request.tripId, request.token, account)
      if (token !== epoch || generation !== joinGeneration) return
      clearPendingInvite(storage); pending = null
      if (location?.hash?.startsWith('#join=')) history?.replaceState(null, '', `${location.pathname}${location.search || ''}`)
      await selectTrip(request.tripId, { invite: request })
    } catch (cause) {
      if (token === epoch && generation === joinGeneration) {
        if (access?.markDenied(cause)) { join.value = { ...request, state: 'access' }; return }
        cloudHome()
        join.value = { ...request, state: joinError(cause) }
      }
    }
  }
  function login(account) {
    const token = ++epoch, skipMigration = !!pending || !!join.value
    clearTimeout(listTimer); listTimer = undefined; ++joinGeneration; openingInvite = null
    stopList?.(); departure = null; removedTrip.value = null; lastKnownTrip = null
    local(); user = account; trips.value = []; quotaCount.value = 0; dialog.value = null; error.value = ''; initialized = false; listFailed = false
    if (!account || !auth.configured) { if (pending) void prepareJoin(token); else if (join.value?.state !== 'invalid') join.value = null; return }
    status.value = 'loading'; source.setReadOnly(true)
    void store.ensureUserDoc(account).catch(cause => { if (token === epoch && !access?.markDenied(cause)) fail(cause) })
    if (pending) void prepareJoin(token)
    let cachedRows
    const initialize = rows => {
      if (initialized || token !== epoch) return
      initialized = true; clearTimeout(listTimer)
      if (skipMigration) return
      let lastSelected
      try { lastSelected = storage?.getItem(selectedKey(account.uid)) } catch { /* optional selection */ }
      const plan = planLogin({ local: source.getLocalTrip(), cloudTrips: rows, lastSelected, uid: account.uid,
        decision: readUploadDecision(account.uid, storage) })
      if (plan.type === 'create-empty') void upload(defaultTrip())
      else if (plan.type === 'use-cloud') void selectTrip(plan.id)
      else { dialog.value = plan; cloudHome() }
    }
    stopList = store.subscribeTrips(account.uid, (rows, metadata = {}) => {
      if (token !== epoch) return
      trips.value = rows
      const count = countOwnedCloudTrips(rows, account.uid)
      quotaCount.value = error.value === 'cloud/trip-limit' ? Math.max(quotaCount.value, count) : count
      if (!skipMigration && activeId.value && !metadata.fromCache && !rows.some(row => row.id === activeId.value) && snapshot) { fallback('tripUnavailable'); return }
      if (initialized) return
      if (skipMigration) { initialized = true; return }
      if (metadata.fromCache && globalThis.navigator?.onLine !== false) {
        cachedRows = rows
        status.value = 'loading'
        listTimer ??= setTimeout(() => initialize(cachedRows), 8000)
        return
      }
      initialize(rows)
    }, cause => { if (token === epoch) { clearTimeout(listTimer); if (!access?.markDenied(cause)) { listFailed = true; fail(cause) } } })
  }

  async function leave() {
    if (!user || !activeId.value || role.value === 'owner' || departure) return
    const id = activeId.value, token = epoch
    departure = { id }; busy.value = true; source.setReadOnly(true)
    try {
      await store.leaveTrip(id, user)
      if (token === epoch) { departure = null; if (activeId.value === id) fallback('', id) }
    } catch (cause) { if (token === epoch) departureFailed(cause) }
  }
  async function changeClaim(method, target) {
    if (!user || !activeId.value || !snapshot) return false
    if (method === 'unclaimMember' && target !== user.uid && role.value !== 'owner') return false
    const token = selection, id = activeId.value, account = user
    error.value = ''
    if (banner.value === 'claimFailed') banner.value = ''
    try {
      await store[method](id, target, ...(method === 'claimMember' ? [account] : []))
      if (token === selection) metaStatus(snapshot?.metadata)
      return true
    } catch (cause) {
      if (token === selection) { fail(cause); banner.value = 'claimFailed' }
      return false
    }
  }
  async function deleteActiveTrip() {
    if (!user || !activeId.value || role.value !== 'owner' || departure) return false
    const id = activeId.value, token = epoch
    const name = tripDoc.value?.name || lastKnownTrip?.name || ''
    departure = { id }; busy.value = true; source.setReadOnly(true); error.value = ''
    try {
      await store.deleteTrip(id)
      if (token !== epoch) return false
      departure = null
      if (activeId.value === id) fallback('', id)
      onTripDeleted(name)
      return true
    } catch (cause) { if (token === epoch) departureFailed(cause); return false }
  }
  function departureFailed(cause) {
    const lost = departure?.lost, id = departure?.id
    departure = null; busy.value = false; source.setReadOnly(role.value === 'viewer')
    if (lost && id === activeId.value) fallback('tripUnavailable', id)
    fail(cause)
  }
  function retry() { error.value = ''; if (listFailed && user) login(user); else if (activeId.value) void selectTrip(activeId.value) }
  const unwatch = watch(access ? [access.cloudUser, auth.user] : auth.user,
    value => login(access ? value[0] : value), { immediate: true, flush: 'sync' })
  const online = () => { if (snapshot) { listenerError = false; metaStatus(snapshot.metadata) } }
  const offline = () => { if (activeId.value) status.value = 'offline' }
  globalThis.window?.addEventListener('online', online); globalThis.window?.addEventListener('offline', offline)
  function stop() {
    clearTimeout(listTimer); clearTimeout(retryTimer); ++joinGeneration
    ++epoch; ++selection; unwatch(); stopList?.(); stopTrip?.(); source.endCloudSession()
    globalThis.window?.removeEventListener('online', online); globalThis.window?.removeEventListener('offline', offline)
  }
  return { trips, activeId, status, error, dialog, busy, role, people, tripDoc, banner, join, claims, myClaimId, removedTrip, choose, selectTrip,
    claimMember: memberId => changeClaim('claimMember', memberId), unclaimMember: uid => changeClaim('unclaimMember', uid),
    newTrip: () => upload(defaultTrip()), uploadLocal: () => {
      if (dialog.value || busy.value || !user) return
      const data = source.getLocalTrip(), conflict = trips.value.find(row => row.id === data.trip.id)
      if (conflict) dialog.value = { type: 'conflict-prompt', id: conflict.id, canOverwrite: conflict.ownerUid === user.uid }
      else promptUpload(true)
    }, retry, stop,
    goHome: () => { removedTrip.value = null; banner.value = ''; cloudHome() },
    useLocal: ({ preserveInvite = false } = {}) => { if (!preserveInvite) closeJoin(); clearTimeout(listTimer); initialized = true; departure = null; removedTrip.value = null; dialog.value = null; banner.value = ''; local() },
    confirmJoin: () => prepareJoin(epoch), closeJoin, retryJoin: () => prepareJoin(epoch), leave, deleteActiveTrip, store }
}
