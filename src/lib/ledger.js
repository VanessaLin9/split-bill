import { splitAmount, toDisplay, roundShares, formatMoney } from './money'

const baseAmount = expense => expense.amountInBase ?? expense.amount

// 底部加總先用旅程換算後的金額，再換成顯示幣別；分攤沿用既有 getOwedBreakdown，不另寫規則（PR #23）。
export function paidByMember(expenses) {
  const paid = {}
  for (const expense of expenses) {
    paid[expense.paidBy] = (paid[expense.paidBy] || 0) + baseAmount(expense)
  }
  return paid
}

export function memberShare(expense, memberId) {
  if (!expense?.sharedWith?.includes(memberId) || !expense.sharedWith.length) return null
  const shares = splitAmount(Number(expense.amount), expense.sharedWith.length, expense.currency)
  return shares[expense.sharedWith.indexOf(memberId)]
}

export function previewShares(amount, currency, sharedWith) {
  const number = Number(amount)
  if (!sharedWith?.length || !Number.isFinite(number) || number <= 0) return {}
  try {
    const shares = splitAmount(number, sharedWith.length, currency)
    return Object.fromEntries(sharedWith.map((id, index) => [id, shares[index]]))
  } catch {
    return {}
  }
}

export function displayMemberAmounts(members, amountsById, currency, trip) {
  const converted = members.map(member => {
    const value = toDisplay(amountsById[member.id] || 0, currency, trip)
    return value === null ? 0 : value
  })
  return roundShares(converted, currency)
}

export function formatShare(amount, currency) {
  if (amount === null || amount === undefined) return '—'
  return formatMoney(amount, currency).replace(/^[^\d-]+/, '')
}

export function settlementItems(finalSettlements, memberNames, t, money) {
  return Object.entries(finalSettlements || {}).flatMap(([debtor, settlements]) =>
    settlements.map(item => ({
      key: `${debtor}->${item.to}`,
      title: memberNames[debtor] || debtor,
      subtitle: `${t('owes')} ${memberNames[item.to] || item.to}`,
      amount: money(item.amount),
    })))
}

export function allSelected(members, sharedWith) {
  return members.length > 0 && members.every(member => sharedWith.includes(member.id))
}
