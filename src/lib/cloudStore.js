import { getFirebase } from './firebase'
import { cloudToTrip, tripToCloud, roleOf, tripFields, sameValue } from './cloudTrip'
import { makeToken } from './invite'
import { isAdminUser } from '../config/admin'
import { MAX_OWNED_CLOUD_TRIPS } from '../config/limits'
import { countOwnedCloudTrips, tripLimitReached, tripLimitError } from './tripQuota'

const equal = sameValue
const now = () => new Date().toISOString()
const person = (user, joinedAt = now()) => ({ displayName: user.displayName || '', photoURL: user.photoURL || '', joinedAt })
const rows = snapshot => snapshot.docs.map(row => ({ id: row.id, data: row.data() }))
const sortedTrips = (snapshot, uid) => snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id, role: roleOf(doc.data(), uid) }))
  .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))

// getClient is injected so every operation can be exercised without the Firebase SDK or network.
export function createCloudStore(getClient = getFirebase) {
  async function client() {
    const value = await getClient()
    if (!value) throw new Error('cloud/not-configured')
    return value
  }
  async function commit(f, db, operations, size = 500) {
    const pending = []
    for (let i = 0; i < operations.length; i += size) {
      const batch = f.writeBatch(db)
      for (const [method, ref, ...args] of operations.slice(i, i + size)) batch[method](ref, ...args)
      pending.push(batch.commit())
    }
    await Promise.all(pending)
  }
  function listen(setup, errCb) {
    let closed = false, unsubscribe
    void client().then(({ db, firestore: f }) => { if (!closed) unsubscribe = setup(f, db) })
      .catch(error => { if (!closed) errCb?.(error) })
    return () => { closed = true; unsubscribe?.() }
  }
  function subscribeTrips(uid, cb, errCb) {
    return listen((f, db) => f.onSnapshot(f.query(f.collection(db, 'trips'), f.where('memberUids', 'array-contains', uid)),
      { includeMetadataChanges: true }, snapshot => cb(sortedTrips(snapshot, uid), snapshot.metadata), errCb), errCb)
  }
  function subscribeTrip(id, cb, errCb) {
    return listen((f, db) => {
      const parent = f.doc(db, 'trips', id), values = {}, metadata = {}, unsubs = []
      let queued = false, closed = false
      const emit = () => {
        queued = false
        if (closed || !values.trip || !['members', 'expenses', 'people'].every(key => key in values)) return
        const snapshots = Object.values(metadata)
        cb({ id, trip: values.trip, members: values.members, expenses: values.expenses,
          people: values.people, data: cloudToTrip({ id, ...values }), metadata: {
            hasPendingWrites: snapshots.some(m => m?.hasPendingWrites), fromCache: snapshots.some(m => m?.fromCache),
          } })
      }
      const receive = key => snapshot => {
        if (closed) return
        if (key === 'trip' && !snapshot.exists()) {
          values.trip = null
          // A cache miss is not proof of deletion; wait for the server result.
          cb(snapshot.metadata?.fromCache ? { id, missing: true, metadata: snapshot.metadata } : null)
          return
        }
        values[key] = key === 'trip' ? snapshot.data() : rows(snapshot)
        metadata[key] = snapshot.metadata
        if (!queued) { queued = true; queueMicrotask(emit) }
      }
      unsubs.push(f.onSnapshot(parent, { includeMetadataChanges: true }, receive('trip'), errCb))
      for (const name of ['members', 'expenses', 'people']) unsubs.push(f.onSnapshot(f.collection(parent, name),
        { includeMetadataChanges: true }, receive(name), errCb))
      return () => { closed = true; unsubs.forEach(unsub => unsub()) }
    }, errCb)
  }
  async function getTrip(id) {
    const { db, firestore: f } = await client(), trip = await f.getDoc(f.doc(db, 'trips', id))
    return trip.exists() ? trip.data() : null
  }
  async function loadTrip(id) {
    const { db, firestore: f } = await client(), parent = f.doc(db, 'trips', id)
    const [trip, members, expenses] = await Promise.all([f.getDoc(parent), ...['members', 'expenses'].map(n => f.getDocs(f.collection(parent, n)))])
    if (!trip.exists()) throw new Error('cloud/trip-not-found')
    return { id, trip: trip.data(), members: rows(members), expenses: rows(expenses), data: cloudToTrip({ id, trip: trip.data(), members: rows(members), expenses: rows(expenses) }) }
  }
  // Query the server's membership list (same index as subscribeTrips), then count only owned trips.
  // A transaction prevents a legacy backfill from overwriting a concurrent increment/decrement.
  async function getTripQuota(user) {
    if (isAdminUser(user)) return 0
    const { db, firestore: f } = await client()
    const trips = await f.getDocsFromServer(f.query(f.collection(db, 'trips'), f.where('memberUids', 'array-contains', user.uid)))
    const actual = countOwnedCloudTrips(trips.docs.map(row => row.data()), user.uid)
    const ref = f.doc(db, 'tripQuota', user.uid)
    return f.runTransaction(db, async tx => {
      const quota = await tx.get(ref), stored = quota.exists() ? quota.data().count : 0
      const count = Math.max(stored, actual)
      if (count > stored) tx.set(ref, { count })
      return count
    })
  }
  async function createTrip(data, user) {
    const count = await getTripQuota(user)
    if (tripLimitReached(count, user)) throw tripLimitError(count)
    const { db, firestore: f } = await client(), cloud = tripToCloud(data, user.uid), parent = f.doc(db, 'trips', cloud.id)
    const ops = [['set', parent, cloud.trip], ['set', f.doc(parent, 'people', user.uid), person(user)]]
    for (const name of ['members', 'expenses']) for (const row of cloud[name]) ops.push(['set', f.doc(parent, name, row.id), row.data, ...(name === 'members' ? [{ merge: true }] : [])])
    try {
      // Reserve one write for quota; retries recheck the latest count across tabs/devices.
      await f.runTransaction(db, async tx => {
        const existing = await tx.get(parent)
        if (existing.exists()) throw new Error('cloud/trip-already-exists')
        if (!isAdminUser(user)) {
          const ref = f.doc(db, 'tripQuota', user.uid), quota = await tx.get(ref)
          const current = quota.exists() ? quota.data().count : 0
          if (tripLimitReached(current, user)) throw tripLimitError(current)
          tx.set(ref, { count: current + 1, lastCreatedTripId: cloud.id })
        }
        for (const [method, ref, ...args] of ops.slice(0, 499)) tx[method](ref, ...args)
      })
    } catch (error) {
      if (!isAdminUser(user) && ['permission-denied', 'firestore/permission-denied'].includes(error.code)) {
        // A concurrent creation may reach the server before this client's list catches up.
        throw tripLimitError(Math.max(count, MAX_OWNED_CLOUD_TRIPS))
      }
      throw error
    }
    // The parent must be acknowledged before later chunks can reference it in rules.
    return commit(f, db, ops.slice(499))
  }
  async function saveChanges(previous, data, role, user) {
    if (!['owner', 'editor'].includes(role)) throw new Error('cloud/read-only')
    const { db, firestore: f } = await client(), cloud = tripToCloud(data, user.uid), parent = f.doc(db, 'trips', cloud.id)
    const previousData = previous.data || (Array.isArray(previous.trip?.members) ? previous : cloudToTrip(previous))
    const before = tripToCloud(previousData, user.uid), changes = {}, ops = [], deletedMembers = []
    for (const key of tripFields) if (!equal(before.trip[key], cloud.trip[key])) changes[key] = cloud.trip[key]
    for (const name of ['members', 'expenses']) {
      const old = new Map(before[name].map(row => [row.id, row.data])), next = new Map(cloud[name].map(row => [row.id, row.data]))
      for (const [id, value] of next) if (!equal(old.get(id), value)) ops.push(['set', f.doc(parent, name, id), value, ...(name === 'members' ? [{ merge: true }] : [])])
      for (const id of old.keys()) if (!next.has(id)) {
        ops.push(['delete', f.doc(parent, name, id)])
        if (name === 'members') deletedMembers.push(id)
      }
    }
    if (ops.length || Object.keys(changes).length) ops.unshift(['update', parent, { ...changes, updatedAt: data.trip.updatedAt }])
    await commit(f, db, ops)
    // commit 會平行送出分批寫入；所有成員刪除成功後，claims delete 才符合規則。
    for (const memberId of deletedMembers) {
      try {
        const claims = await f.getDocsFromServer(f.query(f.collection(parent, 'claims'), f.where('memberId', '==', memberId)))
        const allowed = claims.docs.filter(row => role === 'owner' || row.id === user.uid)
        await commit(f, db, allowed.map(row => ['delete', f.doc(parent, 'claims', row.id)]))
      } catch (error) {
        // 清理失敗不影響已完成的成員刪除；本人下次認領時仍可修復殘留紀錄。
        console.warn('刪除成員後清理認領紀錄失敗', { tripId: cloud.id, memberId }, error)
      }
    }
  }
  async function ensurePerson(id, user) {
    const { db, firestore: f } = await client(), ref = f.doc(db, 'trips', id, 'people', user.uid)
    const old = await f.getDoc(ref)
    return f.setDoc(ref, person(user, old.exists() ? old.data().joinedAt : now()))
  }
  function normalizeInvite(value, token) {
    const expiresAt = value.expiresAt?.toMillis() ?? null
    return { ...value, token, expiresAt, expired: expiresAt !== null && expiresAt <= Date.now() }
  }
  async function getInvite(id, token) {
    const { db, firestore: f } = await client(), doc = await f.getDoc(f.doc(db, 'trips', id, 'invites', token))
    if (!doc.exists() || doc.data().revoked !== false || !['editor', 'viewer'].includes(doc.data().role)) throw new Error('cloud/invalid-link')
    const invite = normalizeInvite(doc.data(), token)
    if (invite.expired) throw new Error('cloud/link-expired')
    return invite
  }
  async function listInvites(id, user, role) {
    const { db, auth, firestore: f } = await client()
    // Preserve older callers that use the signed-in account without explicit scope.
    user ||= auth?.currentUser
    if (!user) throw new Error('cloud/read-only')
    if (!role) {
      const trip = await f.getDoc(f.doc(db, 'trips', id))
      if (!trip.exists()) throw new Error('cloud/trip-not-found')
      role = roleOf(trip.data(), user.uid)
    }
    if (!['owner', 'editor'].includes(role)) throw new Error('cloud/read-only')
    const collection = f.collection(db, 'trips', id, 'invites')
    const query = role === 'owner' ? collection : f.query(collection, f.where('createdBy', '==', user.uid))
    return rows(await f.getDocs(query)).map(row => normalizeInvite(row.data, row.id))
  }
  async function createInvite(id, role, tripName, user, revoke = [], expiresInDays = 7) {
    if (!['editor', 'viewer'].includes(role)) throw new Error('cloud/invalid-role')
    if (![1, 7, 30, null].includes(expiresInDays)) throw new Error('cloud/invalid-expiry')
    const { db, firestore: f } = await client()
    const token = makeToken(), value = { role, revoked: false, tripName, createdAt: now(), createdBy: user.uid,
      expiresAt: expiresInDays === null ? null : f.Timestamp.fromMillis(Date.now() + expiresInDays * 86400000) }
    // The rules enforce creation permissions. Check regeneration targets as well so an
    // editor never submits someone else's tokens, even with a stale dialog list.
    if (revoke.length) {
      const trip = await f.getDoc(f.doc(db, 'trips', id))
      if (!trip.exists()) throw new Error('cloud/trip-not-found')
      const callerRole = roleOf(trip.data(), user.uid)
      if (callerRole !== 'owner') {
        if (callerRole !== 'editor') throw new Error('cloud/read-only')
        const links = await Promise.all(revoke.map(token => f.getDoc(f.doc(db, 'trips', id, 'invites', token))))
        if (links.some(link => link.data()?.createdBy !== user.uid)) throw new Error('cloud/not-invite-creator')
      }
    }
    await commit(f, db, [...revoke.map(token => ['update', f.doc(db, 'trips', id, 'invites', token), { revoked: true }]),
      ['set', f.doc(db, 'trips', id, 'invites', token), value]])
    return normalizeInvite(value, token)
  }
  async function revokeInvite(id, token) {
    const { db, firestore: f } = await client()
    return f.updateDoc(f.doc(db, 'trips', id, 'invites', token), { revoked: true })
  }
  async function joinTrip(id, token, user) {
    const { db, firestore: f } = await client(), parent = f.doc(db, 'trips', id)
    try {
      const trip = await f.getDocFromServer(parent)
      if (trip.exists() && trip.data().memberUids.includes(user.uid)) return
    } catch (error) { if (error.code !== 'permission-denied') throw error }
    const invite = await getInvite(id, token)
    try {
      await commit(f, db, [['set', f.doc(parent, 'joins', user.uid), { token, joinedAt: now() }],
        ['set', f.doc(parent, 'people', user.uid), person(user)],
        ['update', parent, { memberUids: f.arrayUnion(user.uid), [`roles.${user.uid}`]: invite.role }]])
    } catch (error) {
      if (error.code === 'permission-denied') {
        // Expiry can pass between the preview and the server's authorization check.
        try { await getInvite(id, token) }
        catch (cause) { if (cause.message === 'cloud/link-expired') throw cause }
      }
      throw error
    }
  }
  async function claimMember(id, memberId, user) {
    const { db, firestore: f } = await client(), parent = f.doc(db, 'trips', id)
    const ref = f.doc(parent, 'claims', user.uid), claim = await f.getDocFromServer(ref)
    if (claim.exists()) {
      const member = await f.getDocFromServer(f.doc(parent, 'members', claim.data().memberId))
      if (member.data()?.claimedBy === user.uid) {
        throw Object.assign(new Error('cloud/already-claimed'), { code: 'cloud/already-claimed' })
      }
      // claims 不允許 update；殘留紀錄必須先以獨立批次刪除，才可重新 create。
      await commit(f, db, [['delete', ref]])
    }
    return commit(f, db, [['set', ref, { memberId, claimedAt: now() }],
      ['update', f.doc(parent, 'members', memberId), { claimedBy: user.uid }]])
  }
  async function claimCleanup(f, parent, uid) {
    const ref = f.doc(parent, 'claims', uid), claim = await f.getDoc(ref)
    if (!claim.exists()) return []
    const member = f.doc(parent, 'members', claim.data().memberId)
    const exists = (await f.getDoc(member)).exists()
    return [['delete', ref], ...(exists ? [['update', member, { claimedBy: f.deleteField() }]] : [])]
  }
  async function unclaimMember(id, uid) {
    const { db, firestore: f } = await client()
    return commit(f, db, await claimCleanup(f, f.doc(db, 'trips', id), uid))
  }
  async function removeMember(id, uid) {
    const { db, firestore: f } = await client(), parent = f.doc(db, 'trips', id)
    const trip = await f.getDoc(parent)
    if (trip.data().ownerUid === uid) throw new Error('cloud/owner-cannot-leave')
    return commit(f, db, [['update', parent, { memberUids: f.arrayRemove(uid), [`roles.${uid}`]: f.deleteField() }],
      ['delete', f.doc(parent, 'people', uid)], ['delete', f.doc(parent, 'joins', uid)], ...await claimCleanup(f, parent, uid)])
  }
  async function setRole(id, uid, role) {
    if (!['editor', 'viewer'].includes(role)) throw new Error('cloud/invalid-role')
    const { db, firestore: f } = await client()
    return f.updateDoc(f.doc(db, 'trips', id), { [`roles.${uid}`]: role })
  }
  async function deleteTrip(id) {
    const { db, auth, firestore: f } = await client(), parent = f.doc(db, 'trips', id)
    // Editors are allowed to delete rows, so verify ownership BEFORE deleting anything.
    const user = auth?.currentUser
    if (!user || (await f.getDocFromServer(parent)).data()?.ownerUid !== user.uid) throw new Error('cloud/not-owner')
    // Backfill BEFORE touching subcollections, including for legacy accounts already over limit.
    await getTripQuota(user)
    // Authorize every subdocument delete against the still-existing parent.
    for (const name of ['members', 'claims', 'expenses', 'people', 'joins', 'invites']) {
      // Do not delete a parent using an incomplete offline collection cache.
      const docs = await f.getDocsFromServer(f.collection(parent, name))
      await commit(f, db, docs.docs.map(row => ['delete', f.doc(parent, name, row.id)]), 499)
    }
    await f.runTransaction(db, async tx => {
      const trip = await tx.get(parent)
      if (!trip.exists()) return // Another tab already finished deleting this trip.
      if (trip.data().ownerUid !== user.uid) throw new Error('cloud/not-owner')
      if (!isAdminUser(user)) {
        const ref = f.doc(db, 'tripQuota', user.uid), quota = await tx.get(ref)
        const count = quota.exists() ? quota.data().count : 0
        if (count < 1) throw new Error('cloud/invalid-quota')
        tx.set(ref, { count: count - 1, lastDeletedTripId: id })
      }
      tx.delete(parent)
    })
  }
  async function ensureUserDoc(user) {
    const { db, firestore: f } = await client()
    return f.setDoc(f.doc(db, 'users', user.uid), { displayName: user.displayName || '', email: user.email || '',
      photoURL: user.photoURL || '', lastLoginAt: now() }, { merge: true })
  }
  async function requestAccess(user) {
    const { db, firestore: f } = await client()
    return f.setDoc(f.doc(db, 'access', user.uid), { status: 'pending', displayName: user.displayName || '',
      email: user.email || '', photoURL: user.photoURL || '', requestedAt: f.serverTimestamp() })
  }
  function subscribeAccess(uid, cb, errCb) {
    return listen((f, db) => f.onSnapshot(f.doc(db, 'access', uid), { includeMetadataChanges: true },
      snapshot => cb(snapshot.exists() ? snapshot.data() : null, snapshot.metadata), errCb), errCb)
  }
  function subscribeAccessList(cb, errCb) {
    return listen((f, db) => f.onSnapshot(f.query(f.collection(db, 'access'), f.orderBy('requestedAt', 'desc')), { includeMetadataChanges: true },
      snapshot => cb(snapshot.docs.map(row => ({ ...row.data(), uid: row.id }))), errCb), errCb)
  }
  async function setAccessStatus(uid, status, adminUser) {
    const { db, firestore: f } = await client()
    return f.updateDoc(f.doc(db, 'access', uid), { status, decidedAt: f.serverTimestamp(), decidedBy: adminUser.uid })
  }
  return { requestAccess, subscribeAccess, subscribeAccessList, setAccessStatus, subscribeTrips, subscribeTrip, getTrip, loadTrip, getTripQuota, createTrip, saveChanges, ensurePerson, getInvite, listInvites,
    createInvite, revokeInvite, joinTrip, claimMember, unclaimMember,
    leaveTrip: (id, user) => removeMember(id, user.uid), removeMember, setRole, deleteTrip, ensureUserDoc }
}
export const cloudStore = createCloudStore()
