import { describe, expect, it } from 'vitest'
import { defaultTrip } from '../src/lib/storage'
import { tripToCloud, cloudToTrip, stripUndefined, roleOf } from '../src/lib/cloudTrip'

describe('cloud v3 conversion', () => {
  it('keeps claimedBy on loaded member objects but excludes it from every outgoing row', () => {
    const cloud = tripToCloud(defaultTrip(), 'o')
    cloud.members[0].data.claimedBy = 'account'
    const loaded = cloudToTrip(cloud)
    expect(loaded.trip.members[0].claimedBy).toBe('account')
    for (const row of tripToCloud(loaded, 'o').members) expect(row.data).not.toHaveProperty('claimedBy')
  })
  it('keeps historical rate snapshots and separates account fields from local data', () => {
    const data = defaultTrip(), a = data.trip.members[0].id
    data.trip.expenses = [{ id: 'e', amount: 15000, currency: 'KRW', fxRate: 0.024, amountInBase: 360,
      fxSource: 'manual', description: '', paidBy: a, sharedWith: [a], createdAt: '2026-01-01' }]
    const cloud = tripToCloud(data, 'owner'), loaded = cloudToTrip(cloud)
    expect(cloud.trip).toMatchObject({ ownerUid: 'owner', memberUids: ['owner'], roles: {}, schemaVersion: 3 })
    expect(cloud.trip).not.toHaveProperty('memberOrder'); expect(cloud.trip).not.toHaveProperty('expenseOrder')
    expect(loaded.trip).not.toHaveProperty('ownerUid'); expect(loaded.trip).not.toHaveProperty('roles')
    expect(cloud.expenses[0].data).toMatchObject({ currency: 'KRW', amount: 15000, fxRate: 0.024, amountInBase: 360, fxSource: 'manual' })
    expect(loaded.trip.expenses[0]).toEqual(data.trip.expenses[0])
    expect(loaded.trip.members.map(m => m.order)).toEqual([0, 1, 2])
  })
  it('preserves assumed currency markers until explicitly resolved', () => {
    const data = defaultTrip(), a = data.trip.members[0].id
    data.trip.expenses = [{ id: 'e', amount: 15000, paidBy: a, sharedWith: [a] }]
    const cloud = tripToCloud(data, 'o'), loaded = cloudToTrip(cloud)
    expect(cloud.expenses[0].data).toMatchObject({ currency: 'TWD', currencyAssumed: true })
    expect(loaded.trip.expenses[0].currencyAssumed).toBe(true)
    expect(tripToCloud(loaded, 'o').expenses[0].data.currencyAssumed).toBe(true)
  })
  it('orders members numerically then by id, expenses by timestamp then id', () => {
    const data = defaultTrip(), cloud = tripToCloud(data, 'owner')
    cloud.members = [{ id: 'z', data: { name: 'Z', order: 2 } }, { id: 'b', data: { name: 'B', order: 1 } }, { id: 'a', data: { name: 'A', order: 1 } }]
    const expense = { amount: 10, paidBy: 'a', sharedWith: ['a'], currency: 'TWD' }
    cloud.expenses = [{ id: 'z', data: { ...expense, createdAt: '2026' } }, { id: 'b', data: { ...expense, createdAt: '2025' } }, { id: 'a', data: { ...expense, createdAt: '2025' } }]
    const loaded = cloudToTrip(cloud)
    expect(loaded.trip.members.map(m => m.id)).toEqual(['a', 'b', 'z'])
    expect(loaded.trip.expenses.map(e => e.id)).toEqual(['a', 'b', 'z'])
  })
  it('loads Phase 2 order arrays and missing roles', () => {
    const cloud = { id: 'old', trip: { ownerUid: 'o', memberUids: ['o'], memberOrder: ['b', 'a'], expenseOrder: ['z', 'a'] },
      members: ['a', 'b'].map(id => ({ id, data: { name: id } })),
      expenses: ['a', 'z'].map(id => ({ id, data: { amount: 1, paidBy: 'a', sharedWith: ['b'] } })) }
    expect(cloudToTrip(cloud).trip.members.map(m => m.id)).toEqual(['b', 'a'])
    expect(cloudToTrip(cloud).trip.expenses.map(e => e.id)).toEqual(['z', 'a'])
    expect(roleOf(cloud.trip, 'o')).toBe('owner'); expect(roleOf(cloud.trip, 'x')).toBe('viewer')
    expect(roleOf({ ...cloud.trip, roles: { x: 'editor', y: 'viewer' } }, 'x')).toBe('editor')
  })
  it('keeps a dangling expense visible after concurrent member removal', () => {
    const cloud = tripToCloud(defaultTrip(), 'o')
    cloud.expenses = [{ id: 'e', data: { amount: 1, paidBy: 'deleted', sharedWith: ['deleted'] } }]
    expect(cloudToTrip(cloud).trip.expenses).toHaveLength(1)
  })
  it('strips undefined recursively without mutating input', () => {
    const data = { absent: undefined, nested: [undefined, { missing: undefined, keep: null }] }
    expect(stripUndefined(data)).toEqual({ nested: [{ keep: null }] }); expect(data).toHaveProperty('absent')
  })
})
