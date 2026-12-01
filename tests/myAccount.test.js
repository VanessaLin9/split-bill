import { describe, expect, it } from 'vitest'
import { getMyAccount, getMyAccountDisplay } from '../src/lib/myAccount'
import { getFinalSettlements, getOwedBreakdown } from '../src/lib/settlement'
import { roundShares, roundToCurrency, splitAmount, toDisplay } from '../src/lib/money'

const members = ['a', 'b', 'c', 'd'].map(id => ({ id, name: id }))
const trip = { baseCurrency: 'TWD', fxRates: { USD: { rate: 32, source: 'official' }, KRW: { rate: 0.024, source: 'official' } } }
const expenses = [
  { id: 'usd', amount: 10, currency: 'USD', amountInBase: 310, paidBy: 'a', sharedWith: ['a', 'b', 'c'] },
  { id: 'twd', amount: 101, currency: 'TWD', amountInBase: 101, paidBy: 'b', sharedWith: ['a', 'c'] },
  { id: 'krw', amount: 1000, currency: 'KRW', amountInBase: 25, paidBy: 'a', sharedWith: ['b', 'c'] },
]

describe('personal account calculations', () => {
  it('uses saved base amounts and equal unrounded shares across input currencies', () => {
    const account = getMyAccount(expenses, 'a')
    expect(account.paid).toBe(335)
    expect(account.share).toBeCloseTo(310 / 3 + 101 / 2)
    expect(account.net).toBeCloseTo(335 - 310 / 3 - 101 / 2)
    expect(account.rows.map(row => row.id)).toEqual(['usd', 'twd', 'krw'])
    expect(account.rows[2]).toMatchObject({ paidByMe: true, myShare: 0 })
    expect(getMyAccount(expenses, 'c').paid).toBe(0)
    expect(getMyAccount(expenses, 'c').net).toBeLessThan(0)
    expect(getMyAccount(expenses, 'd')).toEqual({ paid: 0, share: 0, net: 0, rows: [], settlements: [] })
  })
  it('includes a payer who does not share, and a participant who never pays', () => {
    const only = [expenses[2]]
    expect(getMyAccount(only, 'a')).toMatchObject({ paid: 25, share: 0, net: 25 })
    expect(getMyAccount(only, 'b')).toMatchObject({ paid: 0, share: 12.5, net: -12.5 })
  })
  it('preserves zero-sum nets and allocates every input-currency minor unit once', () => {
    expect(members.reduce((sum, member) => sum + getMyAccount(expenses, member.id).net, 0)).toBeCloseTo(0, 10)
    for (const expense of expenses) {
      const shares = expense.sharedWith.map(me => getMyAccount([expense], me).rows[0].myShare)
      expect(shares).toEqual(splitAmount(expense.amount, expense.sharedWith.length, expense.currency))
      expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(expense.amount, 10)
    }
  })
  it('filters the existing settlements in both directions without changing their amounts', () => {
    const all = Object.values(getFinalSettlements(expenses)).flat()
    const account = getMyAccount(expenses, 'b')
    expect(account.settlements).toEqual(all.filter(item => item.from === 'b' || item.to === 'b'))
    expect(account.settlements.some(item => item.from === 'b')).toBe(true)
    expect(account.settlements.some(item => item.to === 'b')).toBe(true)
  })
  it.each(['TWD', 'USD', 'KRW'])('converts and allocates summary shares like SettlementPanel in %s', currency => {
    const owed = getOwedBreakdown(expenses)
    const shares = roundShares(members.map(member => toDisplay(owed[member.id] || 0, currency, trip)), currency)
    members.forEach((member, index) => {
      const account = getMyAccountDisplay(expenses, members, member.id, trip, currency)
      expect(account.display.currency).toBe(currency)
      expect(account.display.share).toBe(shares[index])
      expect(account.display.net).toBe(roundToCurrency(toDisplay(account.net, currency, trip), currency))
      expect(account.rows).toEqual(getMyAccount(expenses, member.id).rows)
    })
    const account = getMyAccountDisplay(expenses, members, 'a', trip, currency)
    expect(account.display.paid).toBeCloseTo(currency === 'USD' ? 10.47 : currency === 'KRW' ? 13958 : 335)
    account.display.settlements.forEach((item, index) => {
      const raw = account.settlements[index].amount
      expect(item.amount).toBeCloseTo(currency === 'USD' ? Math.round(raw / 32 * 100) / 100 : Math.round(toDisplay(raw, currency, trip)))
    })
  })
  it('does not create a net balance from display-share remainder allocation', () => {
    const fractional = [
      { amount: 0.01, currency: 'USD', amountInBase: 0.5, paidBy: 'a', sharedWith: ['a'] },
      { amount: 0.01, currency: 'USD', amountInBase: 0.5, paidBy: 'b', sharedWith: ['b'] },
    ]
    const account = getMyAccountDisplay(fractional, members, 'b', trip, 'TWD')
    expect(account.net).toBe(0)
    expect(account.display.net).toBe(0)
    expect(account.settlements).toEqual([])
  })
  it('falls back to the base currency without an official display rate', () => {
    expect(getMyAccountDisplay(expenses, members, 'a', { ...trip, fxRates: {} }, 'USD').display.currency).toBe('TWD')
  })
  it('handles an empty trip', () => {
    expect(getMyAccount([], 'a')).toEqual({ paid: 0, share: 0, net: 0, rows: [], settlements: [] })
  })
})
