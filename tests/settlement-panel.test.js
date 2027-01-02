import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import SettlementPanel from '../src/components/SettlementPanel.vue'
import { translations } from '../src/config/translation'
import { formatMoney } from '../src/lib/money'
import { getTotal, getOwedBreakdown, getFinalSettlements } from '../src/lib/settlement'

async function renderPanel(displayCurrency, fxRates = { KRW: { rate: 0.024, source: 'official' }, USD: { rate: 32, source: 'official' } }, currency = 'TWD', language) {
  const members = ['a', 'b', 'c'].map(id => ({ id, name: id }))
  const expenses = [{ amount: 2, amountInBase: 2, currency, paidBy: 'a', sharedWith: ['a', 'b', 'c'] }]
  return renderToString(createSSRApp(SettlementPanel, {
    members, expenses, trip: { baseCurrency: 'TWD', currencies: ['TWD', 'KRW', 'USD'], fxRates },
    displayCurrency, totalExpenses: getTotal(expenses), expenseBreakdown: getOwedBreakdown(expenses),
    finalSettlements: getFinalSettlements(expenses), memberNames: { a: 'a', b: 'b', c: 'c' }, t: key => language ? translations[language][key] : key,
  }))
}

function shouldPayAmounts(html) {
  const section = html.split('eachOwes')[1] || html.split('每人應付')[1] || html.split('Each person owes')[1]
  return [...section.matchAll(/<span[^>]*>([^<]*)<\/span>/g)]
    .filter((_, index) => index % 2 === 1).map(match => match[1])
}

describe('SettlementPanel', () => {
  it.each(['zh', 'en'])('labels a converted TWD total only when foreign expenses exist in %s', async language => {
    const label = translations[language].convertedTotal.replace('{amount}', formatMoney(2, 'TWD'))
    expect(await renderPanel('TWD', undefined, 'USD', language)).toContain(label)
    expect(await renderPanel('TWD', undefined, 'TWD', language)).not.toContain(label)
    expect(await renderPanel('USD', undefined, 'USD', language)).not.toContain(translations[language].convertedTotal.split('{')[0])
    // Missing display FX falls back to TWD, so the total still needs the label.
    expect(await renderPanel('USD', {}, 'USD', language)).toContain(label)
  })

  it.each([
    ['TWD', [1, 1, 0], 2, 1],
    ['KRW', [28, 28, 27], 83, 28],
    ['USD', [0.02, 0.02, 0.02], 0.06, 0.02],
  ])('allocates shares after conversion to %s and rounds payments individually', async (code, shares, total, payment) => {
    const html = await renderPanel(code)
    expect(shouldPayAmounts(html)).toEqual(shares.map(amount => formatMoney(amount, code)))
    expect(html.split('eachOwes')[0] || html).toContain(formatMoney(total, code))
    const payments = (html.split('whoPaysWhom')[1] || html).split('totalExpenses')[0]
    expect(payments.split(formatMoney(payment, code))).toHaveLength(3)
  })

  it('falls back to base currency when the requested display currency has no rate', async () => {
    const html = await renderPanel('KRW', {})
    expect(shouldPayAmounts(html)).toEqual([1, 1, 0].map(amount => formatMoney(amount, 'TWD')))
    expect(html).toContain(formatMoney(2, 'TWD'))
    expect((html.split('whoPaysWhom')[1] || html).split('totalExpenses')[0].split(formatMoney(1, 'TWD'))).toHaveLength(3)
  })
})
