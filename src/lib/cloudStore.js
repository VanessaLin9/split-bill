import { getFirebase } from './firebase'
import { cloudToTrip, tripToCloud } from './cloudTrip'

// Injection keeps Firestore behavior testable without loading the SDK or using a network.
export function createCloudStore(getClient = getFirebase) {
  const snapshots = new Map()
  const rowSnapshot = rows => new Map(rows.map(row => [row.id, JSON.stringify(row.data)]))
  async function client() {
    const value = await getClient()
    if (!value) throw new Error('cloud/not-configured')
    return value
  }
  async function listTrips(uid) {
    const { db, firestore: f } = await client()
    const snapshot = await f.getDocs(f.query(f.collection(db, 'trips'), f.where('ownerUid', '==', uid)))
    return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
  }
  async function loadTrip(id) {
    const { db, firestore: f } = await client()
    const parent = f.doc(db, 'trips', id)
    const [trip, members, expenses] = await Promise.all([
      f.getDoc(parent), f.getDocs(f.collection(parent, 'members')), f.getDocs(f.collection(parent, 'expenses')),
    ])
    if (!trip.exists()) throw new Error('cloud/trip-not-found')
    const rows = Object.fromEntries([['members', members], ['expenses', expenses]].map(([name, snapshot]) =>
      [name, snapshot.docs.map(row => ({ id: row.id, data: row.data() }))]))
    const data = cloudToTrip({ id, trip: trip.data(), ...rows })
    snapshots.set(id, { members: rowSnapshot(rows.members), expenses: rowSnapshot(rows.expenses) })
    return data
  }
  async function saveTrip(data, uid) {
    const id = data.trip.id
    try {
      const { db, firestore: f } = await client()
      const cloud = tripToCloud(data, uid)
      const parent = f.doc(db, 'trips', cloud.id)
      const previous = snapshots.get(id)
      const next = { members: rowSnapshot(cloud.members), expenses: rowSnapshot(cloud.expenses) }
      let existing = previous
      if (!existing) {
        const collections = await Promise.all(['members', 'expenses'].map(async name => {
          try {
            const snapshot = await f.getDocsFromServer(f.collection(parent, name))
            return [name, new Map(snapshot.docs.map(row => [row.id, null]))]
          } catch (cause) {
            // A new parent is not readable yet under ownsTrip(). Let the atomic
            // write authorize creation; an existing foreign parent still rejects it.
            if (cause.code !== 'permission-denied') throw cause
            return [name, new Map()]
          }
        }))
        existing = Object.fromEntries(collections)
      }
      const operations = [['set', parent, cloud.trip]]
      for (const name of ['members', 'expenses']) {
        for (const row of cloud[name]) {
          if (!previous || previous[name].get(row.id) !== next[name].get(row.id)) {
            operations.push(['set', f.doc(parent, name, row.id), row.data])
          }
        }
        for (const oldId of existing[name].keys()) {
          if (!next[name].has(oldId)) operations.push(['delete', f.doc(parent, name, oldId)])
        }
      }
      // getAfter() rules allow the parent and subdocs in one atomic batch for <=500 operations.
      // Larger saves span batches; the durable pending mirror retries after a partial failure.
      for (let index = 0; index < operations.length; index += 500) {
        const batch = f.writeBatch(db)
        for (const [operation, ref, value] of operations.slice(index, index + 500)) {
          if (operation === 'set') batch.set(ref, value)
          else batch.delete(ref)
        }
        await batch.commit()
      }
      snapshots.set(id, next)
    } catch (cause) {
      // A failed batch may follow committed batches: retry from server ids and rewrite all rows.
      snapshots.delete(id)
      throw cause
    }
  }
  async function ensureUserDoc(user) {
    const { db, firestore: f } = await client()
    await f.setDoc(f.doc(db, 'users', user.uid), {
      displayName: user.displayName || '', email: user.email || '', photoURL: user.photoURL || '',
      lastLoginAt: new Date().toISOString(),
    }, { merge: true })
  }
  return { listTrips, loadTrip, saveTrip, ensureUserDoc }
}
export const cloudStore = createCloudStore()
