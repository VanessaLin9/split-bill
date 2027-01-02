import { describe, expect, it } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { mount, withRender, selectTrigger } from './helpers/vueRenderer'
import addSource from '../src/components/AddExpensePanel.vue?raw'
import expensesSource from '../src/components/ExpensesPanel.vue?raw'
import { SUPPORTED_CURRENCIES } from '../src/config/currencies'
import { renderToString } from 'vue/server-renderer'
import AddExpensePanel from '../src/components/AddExpensePanel.vue'
import ExpensesPanel from '../src/components/ExpensesPanel.vue'
import SettlementPanel from '../src/components/SettlementPanel.vue'
import { defaultTrip } from '../src/lib/storage'
import { tripToCloud, cloudToTrip } from '../src/lib/cloudTrip'
import { resolveUploadCurrency } from '../src/lib/uploadCurrency'
import { getTotal, getOwedBreakdown, getFinalSettlements } from '../src/lib/settlement'
import OfficialRates from '../src/components/OfficialRates.vue'
import { translations } from '../src/config/translation'
import { tabs } from '../src/config/tabs'
import { formatMoney } from '../src/lib/money'

const t = language => key => translations[language][key]
const render = (component, props) => renderToString(createSSRApp(component, props))
const trip = { baseCurrency: 'TWD', currencies: ['TWD', 'KRW'], fxRates: {
  KRW: { rate: 0.025, source: 'official', updatedAt: '2026-11-28T12:00:00Z', officialDate: '2026-11-27' },
} }
const expense = { id: 'one', amount: 50000, currency: 'KRW', fxRate: 0.02326,
  fxSource: 'official', amountInBase: 1163, paidBy: 'a', sharedWith: ['a', 'b'] }
const expenseProps = { trip, memberNames: { a: 'A', b: 'B' } }

describe('simplified currency UI', () => {
  it('offers every supported currency through the reusable dropdown', async () => {
    const view = mount(withRender(AddExpensePanel, addSource), { members: [], amount: '', paidBy: '', description: '', sharedWith: [], currency: 'TWD', trip, t: t('zh') })
    selectTrigger(view, translations.zh.currency).props.onClick(); await nextTick()
    expect(view.find('li').filter(option => option.props.role === 'option').map(option => option.props['data-label'])).toEqual(SUPPORTED_CURRENCIES)
    view.unmount()
  })
  it.each(['zh', 'en'])('shows only the entered amount as primary, with an approximate TWD line in %s', async language => {
    const html = await render(ExpensesPanel, { ...expenseProps, expenses: [expense], t: t(language) })
    expect(html).toContain(formatMoney(50000, 'KRW'))
    expect(html.split(formatMoney(50000, 'KRW'))[0]).not.toContain('NT$')
    // Uses the saved snapshot (1163), not the refreshed rate (1250).
    const approximate = t(language)('approximateAmount').replace('{amount}', formatMoney(1163, 'TWD'))
    expect(html).toContain(approximate)
    expect(html).not.toContain(formatMoney(1250, 'TWD'))
    expect(html).not.toContain('1 KRW =')
    const view = mount(withRender(ExpensesPanel, expensesSource), { ...expenseProps, expenses: [expense], t: t(language) })
    view.find('button')[0].props.onClick(); await nextTick()
    expect(view.text()).toContain(formatMoney(25000, 'KRW'))
    view.unmount()
  })

  it('shows the uploaded and reloaded KRW 15,000 snapshot and labels the TWD settlement total as converted', async () => {
    const local = defaultTrip(), a = local.trip.members[0].id
    local.trip.fxRates = { KRW: { rate: 0.025, source: 'official' } }
    local.trip.expenses = [{ id: 'meal', currency: 'KRW', amount: 15000, fxRate: 0.024, fxSource: 'manual', amountInBase: 360, paidBy: a, sharedWith: [a] }]
    const uploaded = resolveUploadCurrency(local, 'KRW'), loaded = cloudToTrip(tripToCloud(uploaded, 'owner'))
    const memberNames = Object.fromEntries(loaded.trip.members.map(m => [m.id, m.name]))
    const html = await render(ExpensesPanel, { expenses: loaded.trip.expenses, trip: loaded.trip, memberNames, t: t('zh') })
    expect(html).toContain(formatMoney(15000, 'KRW'))
    expect(html).toContain('約 NT$360'); expect(html).not.toContain('NT$15,000')
    const settlement = await render(SettlementPanel, { expenses: loaded.trip.expenses, members: loaded.trip.members,
      trip: loaded.trip, memberNames, displayCurrency: 'TWD', t: t('zh'), totalExpenses: getTotal(loaded.trip.expenses),
      expenseBreakdown: getOwedBreakdown(loaded.trip.expenses), finalSettlements: getFinalSettlements(loaded.trip.expenses) })
    expect(settlement).toContain('約合 NT$360')
  })

  it('shows no estimate for TWD, even when the trip base is not TWD', async () => {
    const html = await render(ExpensesPanel, { ...expenseProps, t: t('en'),
      trip: { ...trip, baseCurrency: 'KRW', fxRates: {} },
      expenses: [{ ...expense, currency: 'TWD', amount: 1000, amountInBase: 40000 }],
    })
    expect(html).toContain(formatMoney(1000, 'TWD'))
    expect(html).not.toContain('approx.')
    expect(html).not.toContain('<p ')
  })

  it('converts a saved base amount to TWD using official rates for an existing non-TWD base', async () => {
    const html = await render(ExpensesPanel, { ...expenseProps, t: t('en'), expenses: [expense],
      trip: { baseCurrency: 'USD', fxRates: { TWD: { rate: 1 / 32, source: 'official' } } },
    })
    expect(html).toContain(`approx. ${formatMoney(expense.amountInBase * 32, 'TWD')}`)
  })

  it('does not invent an approximate TWD amount if conversion has no official rate', async () => {
    const html = await render(ExpensesPanel, { ...expenseProps, t: t('en'), expenses: [expense],
      trip: { baseCurrency: 'KRW', fxRates: {} },
    })
    expect(html).toContain(t('en')('approximateTwdUnavailable'))
    expect(html).not.toContain('NT$')
  })

  it.each(['zh', 'en'])('offers every supported currency and blocks submission without an official rate in %s', async language => {
    const props = { members: [], amount: '', paidBy: '', description: '', sharedWith: [],
      currency: 'USD', trip, t: t(language) }
    const html = await render(AddExpensePanel, props)
    expect(html).toContain('aria-haspopup="listbox"')
    expect(html).toContain('USD')
    expect(html).toContain(t(language)('noRateForExpense'))
    expect(html).toMatch(/<button[^>]*\sdisabled(?:[=>\s])/)
    const baseHtml = await render(AddExpensePanel, { ...props, currency: 'TWD' })
    expect(baseHtml).not.toMatch(/<button[^>]*\sdisabled(?:[=>\s])/)
    const officialHtml = await render(AddExpensePanel, { ...props, currency: 'KRW' })
    expect(officialHtml).not.toMatch(/<button[^>]*\sdisabled(?:[=>\s])/)
    expect(officialHtml).not.toContain(t(language)('noRateForExpense'))
  })

  it('shows a compact reference rate, date, refresh, and translated stale status', async () => {
    const html = await render(OfficialRates, { trip, t: t('en'), status: 'staleRates', loading: false })
    expect(html).toContain('1 KRW = 0.025 TWD')
    expect(html).toContain('Updated: 2026-11-27')
    expect(html).toContain(t('en')('staleRates'))
    expect(html).toContain(t('en')('referenceRates'))
    expect(html).toContain(t('en')('refreshRates'))
  })

  it('defines five mobile tabs including the conditional account tab', () => {
    expect(tabs.map(tab => tab.key)).toEqual(['add', 'expenses', 'settlement', 'members', 'mine'])
  })
})
