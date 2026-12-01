import { getFinalSettlements, getOwedBreakdown } from './settlement'
import { roundShares, roundToCurrency, splitAmount, toDisplay } from './money'

// Keep full precision in base currency, matching getOwedBreakdown and settlements.
export function getMyAccount(expenses, me) {
  const paid = expenses.filter(expense => expense.paidBy === me)
    .reduce((sum, expense) => sum + (expense.amountInBase ?? expense.amount), 0)
  const share = getOwedBreakdown(expenses)[me] || 0
  const rows = expenses.filter(expense => expense.paidBy === me || expense.sharedWith.includes(me))
    .map(expense => {
      const index = expense.sharedWith.indexOf(me)
      return { ...expense, paidByMe: expense.paidBy === me,
        myShare: index < 0 ? 0 : splitAmount(expense.amount, expense.sharedWith.length, expense.currency)[index] }
    })
  const settlements = Object.values(getFinalSettlements(expenses)).flat()
    .filter(item => item.from === me || item.to === me)
  return { paid, share, net: paid - share, rows, settlements }
}

export function getMyAccountDisplay(expenses, members, me, trip, requestedCurrency) {
  const account = getMyAccount(expenses, me)
  const currency = toDisplay(0, requestedCurrency, trip) === null ? trip.baseCurrency : requestedCurrency
  const convert = amount => roundToCurrency(toDisplay(amount, currency, trip), currency)
  const owed = getOwedBreakdown(expenses)
  // Allocate shares across the same ordered members as SettlementPanel, after conversion.
  const shares = roundShares(members.map(member => toDisplay(owed[member.id] || 0, currency, trip)), currency)
  const paid = convert(account.paid), share = shares[members.findIndex(member => member.id === me)] ?? 0
  return { ...account, display: { currency, paid, share, net: convert(account.net),
    settlements: account.settlements.map(item => ({ ...item, amount: convert(item.amount) })) } }
}
