import { afterEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY } from '../src/lib/storage'
import { getTotal, getOwedBreakdown } from '../src/lib/settlement'
import { getMyAccount } from '../src/lib/myAccount'

async function setup() {
  const values = new Map()
  vi.stubGlobal('localStorage', { getItem: key => values.get(key) ?? null, setItem: vi.fn((key, value) => values.set(key, value)) })
  vi.resetModules()
  const state = (await import('../src/composable/useTrip')).useTrip()
  state.applyOfficialRates({ rates: { KRW: 0.024, USD: 32 }, fetchedAt: '2026-12-01' })
  const [a, b] = state.members.value.map(m => m.id)
  state.addExpense({ amount: 15000, currency: 'KRW', paidBy: a, sharedWith: [a, b], description: 'Meal' })
  return { state, a, b, id: state.expenses.value[0].id }
}
afterEach(() => vi.unstubAllGlobals())
const clone = value => JSON.parse(JSON.stringify(value))

describe('useTrip.updateExpense', () => {
  it('saves a local edit, protects identity and preserves snapshots when only references/description change', async () => {
    const { state, a, b, id } = await setup(), before = clone(state.expenses.value[0])
    expect(before).not.toHaveProperty('currencyAssumed')
    expect(state.updateExpense(id, { description: 'Dinner', paidBy: b, sharedWith: [b, b], id: 'fake', createdAt: 'fake', fxRate: 999 })).toBe(true)
    const edited = state.expenses.value[0]
    expect(edited).toEqual({ ...before, description: 'Dinner', paidBy: b, sharedWith: [b] })
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).trip.expenses[0]).toEqual(edited)
    expect(state.removeMember(b)).toBe(false)
    expect(getTotal(state.expenses.value)).toBe(360)
    expect(getOwedBreakdown(state.expenses.value)).toEqual({ [b]: 360 })
    expect(getMyAccount(state.expenses.value, b)).toMatchObject({ paid: 360, share: 360, net: 0 })
    expect(getMyAccount(state.expenses.value, a).rows).toEqual([])
  })
  it('uses current official rates for a new currency and base rate for TWD', async () => {
    const { state, id } = await setup(), before = clone(state.expenses.value[0])
    expect(state.updateExpense(id, { currency: 'USD', amount: '12.34' })).toBe(true)
    expect(state.expenses.value[0]).toMatchObject({ id, createdAt: before.createdAt, currency: 'USD', amount: 12.34, fxRate: 32, fxSource: 'official', amountInBase: 394.88 })
    expect(state.updateExpense(id, { currency: 'TWD', amount: '100' })).toBe(true)
    expect(state.expenses.value[0]).toMatchObject({ currency: 'TWD', fxRate: 1, fxSource: 'base', amountInBase: 100 })
  })
  it.each(['official', 'manual', 'override'])('retains the same-currency %s snapshot after rates refresh or disappear', async fxSource => {
    const { state, id } = await setup()
    state.expenses.value[0].fxSource = fxSource
    state.trip.value.fxRates = {}
    expect(state.updateExpense(id, { currency: 'KRW', amount: '20000' })).toBe(true)
    expect(state.expenses.value[0]).toMatchObject({ fxRate: 0.024, fxSource, amountInBase: 480 })
  })
  it('clears the assumed marker only when saving an explicit currency', async () => {
    const { state, id } = await setup()
    state.expenses.value[0].currencyAssumed = true
    state.updateExpense(id, { description: 'Still unmarked' })
    expect(state.expenses.value[0].currencyAssumed).toBe(true)
    state.updateExpense(id, { currency: 'KRW' })
    expect(state.expenses.value[0]).not.toHaveProperty('currencyAssumed')
  })
  it.each([
    { currency: 'EUR' }, { currency: 'XXX' }, { paidBy: 'missing' },
    { sharedWith: [] }, { sharedWith: ['missing'] }, { sharedWith: null },
    { amount: 0 }, { amount: -1 }, { amount: '' }, { amount: null }, { amount: Infinity },
    { amount: '15000.1' }, { currency: 'USD', amount: '12.345' }, { description: {} },
  ])('rejects invalid patch %o without persisting', async patch => {
    const { state, id } = await setup(), before = clone(state.data.value)
    localStorage.setItem.mockClear()
    expect(state.updateExpense(id, patch)).toBe(false)
    expect(state.data.value).toEqual(before); expect(localStorage.setItem).not.toHaveBeenCalled()
  })
  it('does nothing for a missing expense or a viewer, and writes edits through the cloud writer for an editor', async () => {
    const { state, id } = await setup(), before = clone(state.data.value), writer = vi.fn()
    expect(state.updateExpense('missing', { description: 'No' })).toBe(false)
    state.setCloudTrip(before, writer); state.setReadOnly(true)
    expect(state.updateExpense(id, { description: 'No' })).toBe(false)
    expect(state.data.value).toEqual(before); expect(writer).not.toHaveBeenCalled()
    state.setReadOnly(false); localStorage.setItem.mockClear()
    expect(state.updateExpense(id, { description: 'Cloud edit' })).toBe(true)
    expect(writer).toHaveBeenCalledWith(expect.objectContaining({ trip: expect.objectContaining({ expenses: [expect.objectContaining({ id, description: 'Cloud edit' })] }) }))
    expect(localStorage.setItem).not.toHaveBeenCalled()
    state.endCloudSession(); expect(state.data.value).toEqual(before)
  })
})
