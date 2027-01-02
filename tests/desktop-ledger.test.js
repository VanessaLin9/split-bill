import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount, withRender, selectOption } from './helpers/vueRenderer'
import { translations } from '../src/config/translation'
import { getTotal, getOwedBreakdown, getFinalSettlements } from '../src/lib/settlement'
import { paidByMember, displayMemberAmounts } from '../src/lib/ledger'
import appSource from '../src/App.vue?raw'
import desktopSource from '../src/components/DesktopLayout.vue?raw'
import mobileSource from '../src/components/MobileLayout.vue?raw'
import ledgerSource from '../src/components/DesktopLedger.vue?raw'
import selectSource from '../src/components/AppSelect.vue?raw'
import circleSource from '../src/components/MemberCircle.vue?raw'
import ticketSource from '../src/components/Ticket.vue?raw'
import menuSource from '../src/components/MenuDialog.vue?raw'
import membersSource from '../src/components/MembersPanel.vue?raw'
import mineSource from '../src/components/MyAccountPanel.vue?raw'
import ratesSource from '../src/components/OfficialRates.vue?raw'
import toastSource from '../src/components/ToastHost.vue?raw'
import entrySource from '../src/components/EntryPage.vue?raw'
import addSource from '../src/components/AddExpensePanel.vue?raw'
import expensesSource from '../src/components/ExpensesPanel.vue?raw'
import settlementSource from '../src/components/SettlementPanel.vue?raw'
import headerSource from '../src/components/MobileHeader.vue?raw'

const session = vi.hoisted(() => ({ auth: null, sync: null }))
vi.mock('../src/lib/lazyCloudStore', () => ({ lazyCloudStore: {
  subscribeAccess: (uid, next) => { next({ status: 'approved' }, {}); return () => {} },
  ensureUserDoc: () => Promise.resolve(),
} }))
vi.mock('../src/composable/useAuth', () => ({ useAuth: () => session.auth }))
vi.mock('../src/composable/useCloudSession', () => ({ useCloudSession: () => session.sync }))
vi.mock('../src/lib/fx', async original => ({ ...await original(), fetchOfficialRates: vi.fn().mockRejectedValue(new Error('offline')) }))

const t = key => translations.zh[key]
let view, source
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); await nextTick() }
afterEach(() => { view?.unmount(); source?.endCloudSession(); view = source = null; vi.unstubAllGlobals() })

async function setup({ readOnly = false, width = 1280 } = {}) {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: width }))
  vi.resetModules()
  source = (await import('../src/composable/useTrip')).useTrip()
  const data = source.getLocalTrip()
  data.trip.name = '首爾五日'
  data.trip.fxRates = { KRW: { rate: 0.024, source: 'official' } }
  const [a, b, c] = data.trip.members
  data.trip.expenses = [
    { id: 'e1', description: '烤肉晚餐', amount: 1200, currency: 'TWD', fxRate: 1, fxSource: 'base', amountInBase: 1200, paidBy: a.id, sharedWith: [a.id, b.id, c.id] },
    { id: 'e2', description: '地鐵票', amount: 15000, currency: 'KRW', fxRate: 0.024, fxSource: 'official', amountInBase: 360, paidBy: b.id, sharedWith: [a.id, b.id, c.id] },
  ]
  source.setCloudTrip(data, vi.fn())
  source.setReadOnly(readOnly)
  session.auth = { configured: true, user: ref({ uid: 'owner', displayName: '企鵝' }), status: ref('ready'), error: ref(''), start: vi.fn(), stop: vi.fn(), signOut: vi.fn() }
  session.sync = { activeId: ref(data.trip.id), role: ref(readOnly ? 'viewer' : 'owner'), people: ref([]), myClaimId: ref(''),
    banner: ref(''), join: ref(null), quotaCount: ref(0), trips: ref([{ id: data.trip.id, name: data.trip.name }]),
    status: ref('synced'), error: ref(''), dialog: ref(null), busy: ref(false), stop: vi.fn(), retry: vi.fn(),
    selectTrip: vi.fn(), newTrip: vi.fn(), uploadLocal: vi.fn(), useLocal: vi.fn() }
  for (const [name, raw] of [
    ['AppSelect', selectSource], ['MemberCircle', circleSource], ['Ticket', ticketSource], ['MenuDialog', menuSource],
    ['DesktopLayout', desktopSource], ['MobileLayout', mobileSource], ['DesktopLedger', ledgerSource],
    ['MembersPanel', membersSource], ['MyAccountPanel', mineSource], ['OfficialRates', ratesSource], ['ToastHost', toastSource],
    ['EntryPage', entrySource], ['AddExpensePanel', addSource], ['ExpensesPanel', expensesSource], ['SettlementPanel', settlementSource],
    ['MobileHeader', headerSource],
  ]) {
    const component = (await import(`../src/components/${name}.vue`)).default
    component.render = withRender(component, raw).render
  }
  const App = (await import('../src/App.vue')).default
  view = mount(withRender(App, appSource))
  await tick()
  return { members: data.trip.members }
}

const button = text => view.find('button').find(el => view.text(el).trim() === text || el.props['aria-label'] === text)
const field = label => view.find('input').find(el => el.props['aria-label'] === label)

describe('desktop ledger', () => {
  it('adds an expense from the first row and updates totals', async () => {
    await setup()
    const beforeTotal = getTotal(source.expenses.value)
    field(t('description')).props.onInput({ target: { value: '計程車' } })
    field(t('amount')).props.onInput({ target: { value: '600' } })
    view.find('button').find(el => el.props['aria-label'] === '企鵝').props.onClick()
    view.find('button').find(el => el.props['aria-label'] === '熊熊').props.onClick()
    await tick()
    button(t('addShort')).props.onClick(); await tick()
    expect(source.expenses.value).toHaveLength(3)
    expect(source.expenses.value.at(-1).description).toBe('計程車')
    expect(getTotal(source.expenses.value)).toBe(beforeTotal + 600)
    expect(field(t('description')).props.value).toBe('')
    expect(view.text()).toContain('計程車')
  })

  it('selects and clears every participant, including while editing a row', async () => {
    await setup()
    button(t('selectAllParticipants')).props.onClick(); await tick()
    expect(source.members.value.every(member => view.text().includes(member.name))).toBe(true)
    button(t('clearAllParticipants')).props.onClick(); await tick()
    expect(button(t('selectAllParticipants'))).toBeTruthy()
    button(t('moreActions')).props.onClick(); await tick()
    button(t('editExpense')).props.onClick(); await tick()
    expect(button(t('clearAllParticipants'))).toBeTruthy()
    button(t('clearAllParticipants')).props.onClick(); await tick()
    button(t('selectAllParticipants')).props.onClick(); await tick()
    expect(button(t('clearAllParticipants'))).toBeTruthy()
    button(t('cancelEdit')).props.onClick(); await tick()
    expect(source.expenses.value[0].sharedWith).toHaveLength(3)
  })

  it('saves and cancels inline edits without moving to a dialog', async () => {
    await setup()
    button(t('moreActions')).props.onClick(); await tick()
    button(t('editExpense')).props.onClick(); await tick()
    expect(view.text()).toContain(t('saveExpense'))
    expect(view.find('section').some(section => section.props['aria-label'] === t('editExpenseTitle'))).toBe(false)
    view.find('input').filter(el => el.props['aria-label'] === t('description')).at(-1).props.onInput({ target: { value: '宵夜' } })
    button(t('saveExpense')).props.onClick(); await tick()
    expect(source.expenses.value[0].description).toBe('宵夜')
    button(t('moreActions')).props.onClick(); await tick()
    button(t('editExpense')).props.onClick(); await tick()
    view.find('input').filter(el => el.props['aria-label'] === t('description')).at(-1).props.onInput({ target: { value: '不該存' } })
    button(t('cancelEdit')).props.onClick(); await tick()
    expect(source.expenses.value[0].description).toBe('宵夜')
  })

  it('keeps footer paid, share and result aligned with existing settlement math', async () => {
    await setup()
    const paid = paidByMember(source.expenses.value)
    const owed = getOwedBreakdown(source.expenses.value)
    const paidDisplay = displayMemberAmounts(source.members.value, paid, 'TWD', source.trip.value)
    const owedDisplay = displayMemberAmounts(source.members.value, owed, 'TWD', source.trip.value)
    expect(view.text()).toContain(t('paidTotal'))
    expect(view.text()).toContain(t('owedTotal'))
    expect(view.text()).toContain(t('resultTotal'))
    expect(paidDisplay.reduce((sum, value) => sum + value, 0)).toBe(getTotal(source.expenses.value))
    expect(owedDisplay.reduce((sum, value) => sum + value, 0)).toBe(getTotal(source.expenses.value))
    expect(Object.keys(getFinalSettlements(source.expenses.value)).length).toBeGreaterThan(0)
  })

  it('hides the add row and edit actions for a read-only viewer', async () => {
    await setup({ readOnly: true })
    expect(button(t('addShort'))).toBeUndefined()
    expect(button(t('moreActions'))).toBeUndefined()
    expect(view.text()).toContain(t('readOnly'))
  })

  it('keeps invalid input and shows the existing toast text', async () => {
    await setup()
    field(t('description')).props.onInput({ target: { value: '計程車' } })
    button(t('addShort')).props.onClick(); await tick()
    expect(source.expenses.value).toHaveLength(2)
    expect(field(t('description')).props.value).toBe('計程車')
    expect(view.text()).toContain(t('pleaseSelectParticipants'))
  })
})
