import { SUPPORTED_CURRENCIES } from '../config/currencies'
import { getOfficialRate } from './fx'
import { officialSnapshot } from './expense'

const unmarked = expense => expense.currencyAssumed === true || !SUPPORTED_CURRENCIES.includes(expense.currency)

export function currencySummary(trip) {
  const counts = Object.fromEntries([...SUPPORTED_CURRENCIES, 'unmarked'].map(code => [code, 0]))
  for (const expense of trip.expenses) counts[unmarked(expense) ? 'unmarked' : expense.currency]++
  return counts
}

export function defaultMainCurrency(trip) {
  const counts = currencySummary(trip)
  return SUPPORTED_CURRENCIES.reduce((best, code) => counts[code] > counts[best] ? code : best, 'TWD')
}

// Resolve only the upload snapshot. The original local trip remains available on sign-out.
export function resolveUploadCurrency(data, currency) {
  if (getOfficialRate(currency, data.trip) === null) return null
  const value = JSON.parse(JSON.stringify(data))
  value.trip.expenses = value.trip.expenses.map(expense => {
    if (!unmarked(expense)) return expense
    const resolved = { ...expense, currency, ...officialSnapshot(expense.amount, currency, value.trip) }
    delete resolved.currencyAssumed
    return resolved
  })
  return value
}
