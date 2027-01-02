import { describe, expect, it } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MyAccountPanel from '../src/components/MyAccountPanel.vue'
import source from '../src/components/MyAccountPanel.vue?raw'
import { translations } from '../src/config/translation'
import { formatMoney } from '../src/lib/money'
import { mount, withRender, selectTrigger, selectOption } from './helpers/vueRenderer'

const trip = { baseCurrency: 'TWD', fxRates: { USD: { rate: 32, source: 'official' } } }
const members = [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Chris' }, { id: 'd', name: 'Dana' }]
const expenses = [
  { id: 'foreign', description: 'Lunch', amount: 10, currency: 'USD', amountInBase: 310, paidBy: 'a', sharedWith: ['a', 'b', 'c'] },
  { id: 'base', description: 'Train', amount: 101, currency: 'TWD', amountInBase: 101, paidBy: 'b', sharedWith: ['a', 'c'] },
  { id: 'unrelated', description: 'Private snack', amount: 50, currency: 'TWD', amountInBase: 50, paidBy: 'b', sharedWith: ['b'] },
]
const t = key => translations.zh[key]
const props = { trip, members, expenses, myClaimId: 'a', memberNames: Object.fromEntries(members.map(member => [member.id, member.name])), displayCurrency: 'TWD', t }
const render = overrides => renderToString(createSSRApp(MyAccountPanel, { ...props, ...overrides }))

describe('MyAccountPanel', () => {
  it.each(['zh', 'en'])('renders paid/shared rows, input currency and saved approximate amounts in %s', async language => {
    const html = await render({ t: key => translations[language][key] })
    expect(html).toContain('Lunch'); expect(html).toContain('Train'); expect(html).not.toContain('Private snack')
    expect(html).toContain(formatMoney(10, 'USD')); expect(html).toContain(formatMoney(3.34, 'USD'))
    expect(html).toContain(translations[language].approximateAmount.replace('{amount}', formatMoney(310, 'TWD')))
    expect(html).not.toContain(formatMoney(320, 'TWD'))
    expect(html).toContain('Bob'); expect(html).toContain(translations[language].minePaidThis)
    expect(html).toContain('aria-haspopup="listbox"'); expect(html).not.toContain('undefined')
  })
  it('omits the approximate line for TWD and shows who pays whom in both directions', async () => {
    const html = await render({ myClaimId: 'b' })
    expect(html).toContain(t('mineSettlements'))
    expect(html).toContain('你付給Alice')
    expect(html).toContain('Chris付給你')
    expect(html).toContain('NT$53')
    expect(html).toContain('NT$51')
    const baseHtml = await render({ expenses: [expenses[1]] })
    expect(baseHtml).not.toContain('約 ')
  })
  it.each([['a', '該收', 'text-ink'], ['c', '該付', 'text-danger'], ['d', '已結清', 'text-ink']])('renders %s net status %s', async (myClaimId, label, color) => {
    const html = await render({ myClaimId })
    expect(html).toContain(label); expect(html).toContain(color)
  })
  it('shows a gentle claim prompt and jumps to the members UI', async () => {
    let jumped = false
    const view = mount(withRender(MyAccountPanel, source), { ...props, myClaimId: '', canClaimMember: true, onMembers: () => { jumped = true } })
    expect(view.text()).toContain(t('mineClaimPrompt'))
    expect(view.text(view.find('button')[0])).toBe(t('goToMembersToClaim'))
    view.find('button')[0].props.onClick(); expect(jumped).toBe(true)
    expect(view.find('article')).toHaveLength(0)
    view.unmount()
  })
  it.each(['zh', 'en'])('does not offer claim navigation when claiming is unavailable in %s', async language => {
    const html = await render({ myClaimId: '', canClaimMember: false, t: key => translations[language][key] })
    expect(html).toContain(translations[language].mineClaimUnavailable)
    expect(html).not.toContain('<button')
    expect(html).not.toContain(translations[language].goToMembersToClaim)
  })
  it('shows both empty states for an uninvolved member or an empty trip', async () => {
    for (const overrides of [{ myClaimId: 'd' }, { expenses: [] }]) {
      const html = await render(overrides)
      expect(html).toContain(t('mineNoExpenses')); expect(html).toContain(t('mineNoSettlements'))
      expect(html).toContain('已結清')
    }
  })
  it('uses shared display currency for summaries/settlements while rows retain input currency', async () => {
    const view = mount(withRender(MyAccountPanel, source), { ...props,
      'onUpdate:displayCurrency': value => { view.state.displayCurrency = value } })
    await selectOption(view, t('displayCurrency'), 'USD')
    expect(view.text(selectTrigger(view))).toContain('USD')
    expect(view.text()).toContain(t('minePaid') + formatMoney(9.69, 'USD'))
    expect(view.text()).toContain('Chris付給你')
    expect(view.text()).toContain(formatMoney(3.23, 'USD'))
    expect(view.text()).toContain(formatMoney(101, 'TWD'))
    view.unmount()
  })
})
