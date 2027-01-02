import { CURRENCIES, SUPPORTED_CURRENCIES } from '../config/currencies'
import { getOfficialRate } from './fx'

// 金額檢查獨立出來，編輯畫面才不會在缺成員時把正確金額標成錯誤（PR #22）。
export function validAmount(expense) {
  const { amount, currency } = expense
  const number = Number(amount), factor = 10 ** CURRENCIES[currency]
  return amount !== '' && amount !== null && Number.isFinite(number) && number > 0 &&
    SUPPORTED_CURRENCIES.includes(currency) && Number.isInteger(Math.round(number * factor * 1e8) / 1e8)
}

export function validExpense(expense, trip) {
  const { paidBy, sharedWith, description } = expense
  const ids = new Set(trip.members.map(member => member.id))
  return validAmount(expense) &&
    ids.has(paidBy) && Array.isArray(sharedWith) && sharedWith.length > 0 && sharedWith.every(id => ids.has(id)) &&
    (description === undefined || typeof description === 'string')
}

export function officialSnapshot(amount, currency, trip) {
  const rate = getOfficialRate(currency, trip)
  if (rate === null) return null
  return { fxRate: rate, fxSource: currency === trip.baseCurrency ? 'base' : 'official',
    amountInBase: Number((Number(amount) * rate).toPrecision(10)) }
}

export function editedExpense(expense, patch, trip) {
  const next = { ...expense }
  for (const key of ['description', 'paidBy', 'sharedWith', 'currency', 'amount']) {
    if (Object.hasOwn(patch, key)) next[key] = patch[key]
  }
  if (!validExpense(next, trip)) return null
  next.amount = Number(next.amount)
  next.sharedWith = [...new Set(next.sharedWith)]
  if (next.currency !== expense.currency) {
    const snapshot = officialSnapshot(next.amount, next.currency, trip)
    if (!snapshot) return null
    Object.assign(next, snapshot)
  } else if (next.amount !== expense.amount) {
    if (!Number.isFinite(expense.fxRate) || expense.fxRate <= 0) return null
    next.amountInBase = Number((next.amount * expense.fxRate).toPrecision(10))
  }
  if (Object.hasOwn(patch, 'currency')) delete next.currencyAssumed
  return next
}
