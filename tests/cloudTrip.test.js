import { describe, expect, it } from 'vitest'
import { defaultTrip, sanitizeV3 } from '../src/lib/storage'
import { tripToCloud, cloudToTrip, stripUndefined } from '../src/lib/cloudTrip'
import { getFinalSettlements, getTotal } from '../src/lib/settlement'

function fixture() {
  const data = defaultTrip()
  const [a, b] = data.trip.members
  data.trip.name = '首爾 Seoul'
  data.trip.fxRates = { KRW: { rate: 0.025, source: 'official', officialDate: '2026-11-27', updatedAt: '2026-11-28' } }
  data.trip.members[0].color = 'blue'
  data.trip.expenses = [
    { id: 'z-first', amount: 50000, currency: 'KRW', fxRate: 0.023456789, amountInBase: 1172.839451,
      fxSource: 'override', paidBy: a.id, sharedWith: [a.id, b.id], description: '餐點', createdAt: '2026-11-28' },
    { id: 'a-last', amount: 100, currency: 'TWD', fxRate: 1, amountInBase: 100,
      fxSource: 'base', paidBy: b.id, sharedWith: [a.id, b.id], description: '', createdAt: '2026-11-29' },
  ]
  return data
}
describe('cloud v3 conversion', () => {
  it('round trips all v3 fields, extras, member/expense order, currencies and historical rate snapshots', () => {
    const data = fixture()
    const cloud = tripToCloud(data, 'owner')
    expect(cloud.trip).toMatchObject({ ownerUid: 'owner', memberUids: ['owner'], schemaVersion: 3 })
    // Firestore query order is unrelated to the array order in v3.
    cloud.members.reverse(); cloud.expenses.reverse()
    const downloaded = cloudToTrip(cloud)
    expect(downloaded).toEqual(sanitizeV3(data))
    expect(downloaded.trip.expenses[0].fxRate).toBe(0.023456789)
    expect(getTotal(downloaded.trip.expenses)).toEqual(getTotal(data.trip.expenses))
    expect(getFinalSettlements(downloaded.trip.expenses)).toEqual(getFinalSettlements(data.trip.expenses))
  })
  it('strips undefined recursively without changing null or mutating input', () => {
    const data = fixture()
    data.trip.extra = { absent: undefined, nested: [undefined, { missing: undefined, keep: null }] }
    data.trip.members[0].absent = undefined
    const result = tripToCloud(data, 'owner')
    expect(result.trip.extra).toEqual({ nested: [{ keep: null }] })
    expect(result.members[0].data).not.toHaveProperty('absent')
    expect(cloudToTrip(result)).toEqual(stripUndefined(sanitizeV3(data)))
    expect(data.trip.members[0]).toHaveProperty('absent')
  })
})
