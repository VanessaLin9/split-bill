import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { countOwnedCloudTrips, tripLimitReached, tripLimitMessage } from '../src/lib/tripQuota'
import { MAX_OWNED_CLOUD_TRIPS } from '../src/config/limits'
import { ADMIN_EMAIL } from '../src/config/admin'
import { defaultTrip } from '../src/lib/storage'
import { translations } from '../src/config/translation'
import TripSwitcher from '../src/components/TripSwitcher.vue'
import SyncDialog from '../src/components/SyncDialog.vue'
import EntryPage from '../src/components/EntryPage.vue'
import RemovedTripPage from '../src/components/RemovedTripPage.vue'
import { setup } from './helpers/cloudStore'

const user = { uid: 'o' }
function seedOwned(documents, count) {
  for (let i = 0; i < count; i++) documents.set(`trips/owned-${i}`, { ownerUid:'o', memberUids:['o'] })
}

describe('owned cloud trip quota', () => {
  it('counts only ownership in the cloud list, ignoring shared and local data', () => {
    const local = defaultTrip()
    expect(countOwnedCloudTrips([{ ownerUid:'o' }, { ownerUid:'friend' }, local.trip], 'o')).toBe(1)
    expect(tripLimitReached(9, user)).toBe(false)
    expect(tripLimitReached(10, user)).toBe(true)
    expect(tripLimitReached(12, user)).toBe(true)
  })
  it('exempts only the verified admin', async () => {
    const { store, f, batches } = setup(), admin = { uid:'o', email:ADMIN_EMAIL, emailVerified:true }
    expect(tripLimitReached(100, admin)).toBe(false)
    expect(tripLimitReached(10, { ...admin, emailVerified:false })).toBe(true)
    await store.createTrip(defaultTrip(), admin)
    expect(f.getDocsFromServer).not.toHaveBeenCalled()
    expect(batches.flat().some(op => op[1].startsWith('tripQuota/'))).toBe(false)
  })
  it('creates the 10th with exactly one quota increment in the parent transaction', async () => {
    const { store, documents, batches } = setup(), data = defaultTrip()
    seedOwned(documents, 9); documents.set('tripQuota/o', { count:9 })
    documents.set('trips/joined', { ownerUid:'friend', memberUids:['friend', 'o'] })
    await store.createTrip(data, user)
    expect(batches[0]).toContainEqual(['set', 'tripQuota/o', { count:10, lastCreatedTripId:data.trip.id }])
    expect(batches[0]).toContainEqual(['set', `trips/${data.trip.id}`, expect.objectContaining({ ownerUid:'o' })])
    await expect(store.createTrip(defaultTrip(), user)).rejects.toMatchObject({code:'cloud/trip-limit', count:10})
  })
  it.each([undefined, 3])('raises a legacy counter from %s to 12 and blocks new creation without deleting anything', async initial => {
    const { store, documents, batches } = setup()
    seedOwned(documents, 12)
    if (initial !== undefined) documents.set('tripQuota/o', {count:initial})
    await expect(store.createTrip(defaultTrip(), user)).rejects.toMatchObject({code:'cloud/trip-limit', count:12})
    expect(batches).toEqual([[['set', 'tripQuota/o', {count:12}]]])
    expect([...documents.keys()].filter(key => key.startsWith('trips/'))).toHaveLength(12)
  })
  it('keeps a higher stored quota instead of lowering it to a stale query result', async () => {
    const { store, documents, batches } = setup()
    seedOwned(documents, 2); documents.set('tripQuota/o', {count:10})
    await expect(store.createTrip(defaultTrip(), user)).rejects.toMatchObject({code:'cloud/trip-limit', count:10})
    expect(batches).toEqual([])
  })
  it('backfills before deleting legacy trips, frees slots atomically, and permits creation at 9', async () => {
    const { store, documents, batches } = setup()
    seedOwned(documents, 12)
    for (let i = 0; i < 3; i++) await store.deleteTrip(`owned-${i}`)
    for (let i = 0; i < 3; i++) expect(batches[i + 1]).toEqual([
      ['set', 'tripQuota/o', {count:11-i, lastDeletedTripId:`owned-${i}`}], ['delete', `trips/owned-${i}`],
    ])
    expect(documents.get('tripQuota/o').count).toBe(9)
    await store.createTrip(defaultTrip(), user)
    expect(documents.get('tripQuota/o').count).toBe(10)
  })
  it('does not double count an existing parent or free a slot twice on repeated deletion', async () => {
    const { store, documents } = setup(), data = defaultTrip()
    await store.createTrip(data, user)
    await expect(store.createTrip(data, user)).rejects.toThrow('cloud/trip-already-exists')
    expect(documents.get('tripQuota/o').count).toBe(1)
    await store.deleteTrip(data.trip.id)
    await expect(store.deleteTrip(data.trip.id)).rejects.toThrow('cloud/not-owner')
    expect(documents.get('tripQuota/o').count).toBe(0)
  })
  it.each(['zh', 'en'])('renders translated limit counts and deletion guidance at create entry points in %s', async lang => {
    const t = key => translations[lang][key], quotaMessage = tripLimitMessage(t, MAX_OWNED_CLOUD_TRIPS)
    expect(quotaMessage).toContain('10/10')
    expect(quotaMessage).toContain(lang === 'zh' ? '請先刪除' : 'Delete an old')
    for (const [component, props] of [
      [TripSwitcher, {trips:[], status:'synced'}], [SyncDialog, {plan:{type:'conflict-prompt', canOverwrite:true}}], [EntryPage, {mode:'home'}],
      [RemovedTripPage, {removed:{name:'old'}, trips:[]}],
    ]) {
      const html = await renderToString(createSSRApp(component, {...props, t, quotaMessage}))
      expect(html).toContain('10/10'); expect(html).toContain('role="status"')
    }
    expect(tripLimitMessage(t, 12)).toContain('12/10')
  })
})
