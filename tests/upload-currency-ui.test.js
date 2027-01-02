import { afterEach, describe, expect, it } from 'vitest'
import { nextTick, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { mount, withRender, selectTrigger, selectOption } from './helpers/vueRenderer'
import SyncDialog from '../src/components/SyncDialog.vue'
import source from '../src/components/SyncDialog.vue?raw'
import { translations } from '../src/config/translation'
import { defaultTrip } from '../src/lib/storage'
import { currencySummary, defaultMainCurrency, resolveUploadCurrency } from '../src/lib/uploadCurrency'

let view
const t = key => translations.zh[key]
afterEach(() => { view?.unmount(); view = null })
function data() {
  const data = defaultTrip(), a = data.trip.members[0].id
  data.trip.fxRates = { KRW: { rate: 0.024, source: 'official' } }
  data.trip.expenses = ['KRW', 'KRW', 'KRW', 'TWD', null, null].map((currency, index) => ({
    id: String(index), amount: 15000, currency: currency || 'TWD', ...(currency ? {} : { currencyAssumed: true }),
    paidBy: a, sharedWith: [a], fxRate: currency === 'KRW' ? 0.02 : 1, fxSource: 'manual', amountInBase: 300,
  }))
  return data
}
const button = label => view.find('button').find(b => view.text(b) === t(label))

describe('upload currency UI', () => {
  it('summarizes explicit currencies separately from unmarked expenses and defaults to the most common explicit currency', async () => {
    const local = data()
    expect(currencySummary(local.trip)).toEqual({ TWD: 1, KRW: 3, USD: 0, JPY: 0, EUR: 0, unmarked: 2 })
    expect(defaultMainCurrency(local.trip)).toBe('KRW')
    view = mount(withRender(SyncDialog, source), { plan: { type: 'upload-currency', data: local }, t })
    await nextTick()
    expect(view.text()).toContain('1 筆台幣、3 筆韓元、2 筆未標示幣別')
    expect(view.text(selectTrigger(view))).toContain('韓元 (KRW)')
    expect(view.find('button').some(b => b.props['aria-label'] === t('close'))).toBe(true)
    expect(button('uploadConfirm').props.disabled).toBe(false)
    const panel = view.find('section')[0]
    expect(panel.props.class).toContain('overflow-hidden'); expect(panel.props.class).toContain('max-h-')
    expect(view.find('div').some(el => String(el.props.class || '').includes('dialog-scroll'))).toBe(true)
    expect(button('uploadConfirm').props.class).toContain('min-h-11')
  })
  it('falls back to TWD for unknown-only/empty trips and uses base snapshots without mutating local data', () => {
    const local = data(); local.trip.expenses = local.trip.expenses.slice(4)
    expect(defaultMainCurrency(local.trip)).toBe('TWD')
    const before = JSON.stringify(local), uploaded = resolveUploadCurrency(local, 'TWD')
    expect(uploaded.trip.expenses[0]).toMatchObject({ currency: 'TWD', fxRate: 1, fxSource: 'base', amountInBase: 15000 })
    expect(uploaded.trip.expenses[0]).not.toHaveProperty('currencyAssumed')
    expect(JSON.stringify(local)).toBe(before)
    expect(defaultMainCurrency(defaultTrip().trip)).toBe('TWD')
  })
  it('disables currencies without rates and guards confirm even against programmatic submissions', async () => {
    const local = data(); local.trip.fxRates = {}
    const choices = []
    view = mount(withRender(SyncDialog, source), { plan: { type: 'upload-currency', data: local }, t, onChoose: (...args) => choices.push(args) })
    await nextTick()
    expect(button('uploadConfirm').props.disabled).toBe(true)
    expect(view.text()).toContain(t('uploadRateRequired'))
    selectTrigger(view).props.onClick(); await nextTick()
    expect(view.find('li').find(o => view.text(o).includes('KRW')).props['aria-disabled']).toBe(true)
    selectTrigger(view).props.onKeydown({ key: 'Escape', preventDefault() {}, stopPropagation() {} }); await nextTick()
    button('uploadConfirm').props.onClick(); expect(choices).toEqual([])
    await selectOption(view, t('mainCurrency'), '台幣 (TWD)')
    button('uploadConfirm').props.onClick(); expect(choices).toEqual([['confirm-upload', 'TWD']])
    button('cancel').props.onClick()
    view.find('div')[0].props.onKeydown({ key: 'Escape', stopPropagation() {} })
    expect(choices.slice(1)).toEqual([['cancel'], ['cancel']])
  })
  it.each(['zh', 'en'])('translates the complete currency step in %s', async language => {
    const html = await renderToString(createSSRApp(SyncDialog, { plan: { type: 'upload-currency', data: data() }, t: key => translations[language][key] }))
    expect(html).not.toContain('undefined')
    for (const key of ['uploadCurrencyTitle', 'mainCurrency', 'uploadConfirm', 'cancel']) expect(html).toContain(translations[language][key])
  })
  it('provides every new key in both locales', () => {
    const keys = ['uploadCurrencyTitle', 'uploadCurrencyCount', 'currencySummarySeparator', 'mainCurrency', 'currencyUnmarked',
      'currencyTWD', 'currencyKRW', 'currencyUSD', 'currencyJPY', 'currencyEUR', 'uploadCurrencyHelp', 'uploadRateRequired',
      'uploadConfirm', 'editExpense', 'editExpenseTitle', 'saveChanges']
    for (const locale of ['zh', 'en']) for (const key of keys) expect(translations[locale][key]).toEqual(expect.any(String))
    expect(Object.keys(translations.zh).sort()).toEqual(Object.keys(translations.en).sort())
  })
})
