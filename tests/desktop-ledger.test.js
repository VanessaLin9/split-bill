import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount, withRender, selectOption } from './helpers/vueRenderer'
import { translations } from '../src/config/translation'
import { getTotal, getOwedBreakdown, getFinalSettlements } from '../src/lib/settlement'
import { paidByMember, displayMemberAmounts, formatShare } from '../src/lib/ledger'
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
import accessSource from '../src/components/AccessScreen.vue?raw'
import bannerSource from '../src/components/AccessBanner.vue?raw'
import entryCardSource from '../src/components/EntryCard.vue?raw'
import joinSource from '../src/components/JoinDialog.vue?raw'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'

const styleSource = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')

const session = vi.hoisted(() => ({ auth: null, sync: null, accessStatus: 'approved' }))
vi.mock('../src/lib/lazyCloudStore', () => ({ lazyCloudStore: {
  subscribeAccess: (uid, next) => { next({ status: session.accessStatus }, {}); return () => {} },
  ensureUserDoc: () => Promise.resolve(),
} }))
vi.mock('../src/composable/useAuth', () => ({ useAuth: () => session.auth }))
vi.mock('../src/composable/useCloudSession', () => ({ useCloudSession: () => session.sync }))
vi.mock('../src/lib/fx', async original => ({ ...await original(), fetchOfficialRates: vi.fn().mockRejectedValue(new Error('offline')) }))

const t = key => translations.zh[key]
let view, source
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); await nextTick() }
afterEach(() => { view?.unmount(); source?.endCloudSession(); view = source = null; vi.unstubAllGlobals() })

async function setup({ readOnly = false, width = 1280, signedIn = true, cloud = true, accessStatus = 'approved', localChoice = true, fxRates } = {}) {
  session.accessStatus = accessStatus
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  vi.stubGlobal('document', Object.assign(new EventTarget(), { body: { style: {} } }))
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: width, innerHeight: 900 }))
  vi.resetModules()
  source = (await import('../src/composable/useTrip')).useTrip()
  const data = source.getLocalTrip()
  data.trip.name = '首爾五日'
  data.trip.fxRates = fxRates === undefined ? { KRW: { rate: 0.024, source: 'official' } } : fxRates
  const [a, b, c] = data.trip.members
  data.trip.expenses = [
    { id: 'e1', description: '烤肉晚餐', amount: 1200, currency: 'TWD', fxRate: 1, fxSource: 'base', amountInBase: 1200, paidBy: a.id, sharedWith: [a.id, b.id, c.id] },
    { id: 'e2', description: '地鐵票', amount: 15000, currency: 'KRW', fxRate: 0.024, fxSource: 'official', amountInBase: 360, paidBy: b.id, sharedWith: [a.id, b.id, c.id] },
  ]
  if (cloud) source.setCloudTrip(data, vi.fn())
  else source.data.value = data
  source.setReadOnly(readOnly)
  session.auth = { configured: true, user: ref(signedIn ? { uid: 'owner', displayName: '企鵝' } : null), status: ref('ready'), error: ref(''), start: vi.fn(), stop: vi.fn(), signOut: vi.fn() }
  session.sync = { activeId: ref(cloud ? data.trip.id : ''), role: ref(readOnly ? 'viewer' : 'owner'), people: ref([]), myClaimId: ref(''),
    banner: ref(''), join: ref(null), quotaCount: ref(0), trips: ref([{ id: data.trip.id, name: data.trip.name }]),
    status: ref(cloud ? 'synced' : 'local'), error: ref(''), dialog: ref(null), busy: ref(false), stop: vi.fn(), retry: vi.fn(),
    selectTrip: vi.fn(), newTrip: vi.fn(), uploadLocal: vi.fn(), useLocal: vi.fn(() => { session.sync.activeId.value = ''; session.sync.status.value = 'local' }) }
  for (const [name, raw] of [
    ['AppSelect', selectSource], ['MemberCircle', circleSource], ['Ticket', ticketSource], ['MenuDialog', menuSource],
    ['DesktopLayout', desktopSource], ['MobileLayout', mobileSource], ['DesktopLedger', ledgerSource],
    ['MembersPanel', membersSource], ['MyAccountPanel', mineSource], ['OfficialRates', ratesSource], ['ToastHost', toastSource],
    ['EntryPage', entrySource], ['AddExpensePanel', addSource], ['ExpensesPanel', expensesSource], ['SettlementPanel', settlementSource],
    ['MobileHeader', headerSource], ['AccessScreen', accessSource], ['AccessBanner', bannerSource],
    ['EntryCard', entryCardSource], ['JoinDialog', joinSource], ['InAppBrowserNotice', noticeSource],
  ]) {
    const component = (await import(`../src/components/${name}.vue`)).default
    component.render = withRender(component, raw).render
  }
  const App = (await import('../src/App.vue')).default
  view = mount(withRender(App, appSource))
  await tick()
  if (!cloud && localChoice) {
    const local = button(t('tryLocal')) || button(t('switchToLocal'))
    if (local) { local.props.onClick(); await tick() }
  }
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

  it('shows each selected member share inside the circle once an amount is entered', async () => {
    const { members } = await setup()
    field(t('amount')).props.onInput({ target: { value: '600' } })
    view.find('button').find(el => el.props['aria-label'] === members[0].name).props.onClick()
    view.find('button').find(el => el.props['aria-label'] === members[1].name).props.onClick()
    await tick()
    const share = formatShare(300, 'TWD')
    const selected = name => view.find('button').find(el => el.props['aria-label'] === name)
    expect(view.text(selected(members[0].name))).toContain(share)
    expect(view.text(selected(members[1].name))).toContain(share)
    expect(view.text(selected(members[0].name))).not.toContain('✓')
    field(t('amount')).props.onInput({ target: { value: '' } })
    await tick()
    expect(view.text(selected(members[0].name))).toContain('✓')
    field(t('amount')).props.onInput({ target: { value: '999999' } })
    view.find('button').find(el => el.props['aria-label'] === members[2].name).props.onClick()
    await tick()
    expect(view.text(selected(members[0].name))).toContain(formatShare(333333, 'TWD'))
    expect(styleSource).toContain('.ledger-table .col-member .member-circle.is-amount { white-space: normal; }')
    expect(styleSource).toMatch(/\.member-amount\s*\{[^}]*word-break:\s*keep-all/)
    expect(styleSource).not.toMatch(/\.member-amount\s*\{[^}]*overflow-wrap:\s*anywhere/)
  })

  it('sizes circle amounts by character count and wraps long amounts only after commas', async () => {
    const { members } = await setup()
    const circle = name => view.find('button').find(el => el.props['aria-label'] === name)
      .children.find(el => String(el.props.class || '').includes('member-circle'))
    field(t('amount')).props.onInput({ target: { value: '600' } })
    view.find('button').find(el => el.props['aria-label'] === members[0].name).props.onClick()
    view.find('button').find(el => el.props['aria-label'] === members[1].name).props.onClick()
    await tick()
    expect(String(circle(members[0].name).props.class)).toContain('is-amount-short')
    expect(String(circle(members[0].name).props.class)).not.toContain('is-amount-tiny')
    field(t('amount')).props.onInput({ target: { value: '6172839' } })
    view.find('button').find(el => el.props['aria-label'] === members[1].name).props.onClick()
    await tick()
    const longShare = formatShare(6172839, 'TWD')
    expect(longShare).toBe('6,172,839')
    expect(view.text(circle(members[0].name))).toBe(longShare)
    expect(String(circle(members[0].name).props.class)).toContain('is-amount-tiny')
    expect(String(circle(members[0].name).props.class)).not.toContain('is-amount-short')
    expect(view.find('wbr').length).toBeGreaterThanOrEqual(2)
    expect(styleSource).toContain('.member-circle.is-amount-short { font-size: 0.875rem; }')
    expect(styleSource).toContain('.member-circle.is-amount-mid { font-size: 0.75rem; }')
    expect(styleSource).toContain('.member-circle.is-amount-tiny { font-size: 0.625rem; }')
    expect(styleSource).toContain('box-shadow: 2px 0 0 var(--card);')
  })

  it('does not submit or save while an IME composition is confirming with Enter', async () => {
    await setup()
    const composing = { key: 'Enter', isComposing: true, preventDefault: vi.fn() }
    field(t('description')).props.onInput({ target: { value: '計程車' } })
    field(t('amount')).props.onInput({ target: { value: '600' } })
    view.find('button').find(el => el.props['aria-label'] === '企鵝').props.onClick()
    field(t('description')).props.onKeydown(composing)
    field(t('amount')).props.onKeydown({ key: 'Enter', keyCode: 229, preventDefault: vi.fn() })
    await tick()
    expect(source.expenses.value).toHaveLength(2)
    expect(field(t('description')).props.value).toBe('計程車')
    expect(composing.preventDefault).not.toHaveBeenCalled()
    button(t('moreActions')).props.onClick(); await tick()
    button(t('editExpense')).props.onClick(); await tick()
    const editDescription = view.find('input').filter(el => el.props['aria-label'] === t('description')).at(-1)
    editDescription.props.onInput({ target: { value: '計程車到' } })
    editDescription.props.onKeydown({ key: 'Enter', isComposing: true, preventDefault: vi.fn() })
    await tick()
    expect(source.expenses.value[0].description).toBe('烤肉晚餐')
    expect(view.text()).toContain(t('saveExpense'))
  })

  it('cancels inline editing with Escape from the member circle and restores focus', async () => {
    await setup()
    button(t('moreActions')).props.onClick(); await tick()
    button(t('editExpense')).props.onClick(); await tick()
    view.find('input').filter(el => el.props['aria-label'] === t('description')).at(-1).props.onInput({ target: { value: '不該存' } })
    const circle = view.find('button').filter(el => el.props['aria-label'] === '企鵝' && el.props['aria-pressed'] !== undefined).at(-1)
    circle.props.onKeydown({ key: 'Escape', preventDefault: vi.fn() })
    await tick()
    expect(view.text()).not.toContain(t('saveExpense'))
    expect(source.expenses.value[0].description).toBe('烤肉晚餐')
    expect(button(t('moreActions')).focused).toBe(true)
  })

  it('keeps the first Escape for an open dropdown, then cancels the row', async () => {
    await setup()
    button(t('moreActions')).props.onClick(); await tick()
    button(t('editExpense')).props.onClick(); await tick()
    const payer = view.find('button').find(el => el.props['aria-label'] === t('payer') && el.props['aria-haspopup'] === 'listbox')
    payer.props.onClick(); await tick()
    expect(payer.props['aria-expanded']).toBe(true)
    payer.props.onKeydown({ key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() })
    await tick()
    expect(payer.props['aria-expanded']).toBe(false)
    expect(view.text()).toContain(t('saveExpense'))
    const row = view.find('tr').find(el => String(el.props.class || '').includes('is-editing') || el.props.class?.['is-editing'])
    row.props.onKeydown({ key: 'Escape', preventDefault: vi.fn() })
    await tick()
    expect(view.text()).not.toContain(t('saveExpense'))
  })

  it('places the row menu in body so later sticky cells cannot cover it', async () => {
    await setup()
    const more = button(t('moreActions'))
    more.getBoundingClientRect = () => ({ left: 1100, right: 1180, top: 240, bottom: 284, width: 80 })
    more.props.onClick(); await tick()
    const menu = view.find('div').find(el => el.props.role === 'menu' && view.text(el).includes(t('editExpense')))
    expect(menu.parent.type).toBe('body')
    expect(String(menu.props.class || '')).toContain('menu-pop-fixed')
    expect(menu.props.style.left).toBeTruthy()
    button(t('editExpense')).props.onClick(); await tick()
    expect(view.text()).toContain(t('saveExpense'))
  })

  it('shows the missing-rate message as soon as a currency without a rate is chosen', async () => {
    await setup({ fxRates: {} })
    field(t('description')).props.onInput({ target: { value: '炸雞' } })
    field(t('amount')).props.onInput({ target: { value: '42000' } })
    await selectOption(view, t('currency'), 'KRW'); await tick()
    expect(view.text()).toContain(t('noRateForExpense'))
    expect(button(t('addShort')).props.disabled).toBe(true)
    expect(field(t('description')).props.value).toBe('炸雞')
    expect(field(t('amount')).props.value).toBe('42000')
    expect(source.expenses.value).toHaveLength(2)
  })

  it('keeps long item text from stretching the first column', async () => {
    await setup()
    const longZh = '這是一段用來確認項目欄不會把金額和成員欄擠出畫面的很長中文說明文字需要換行顯示'
    const longEn = 'SupercalifragilisticexpialidociousWithoutAnyBreakOpportunity'
    source.expenses.value[0].description = longZh
    source.expenses.value[1].description = longEn
    await tick()
    expect(view.text()).toContain(longZh)
    expect(view.text()).toContain(longEn)
    expect(styleSource).toMatch(/\.ledger-table \.col-item\s*\{[^}]*max-width:\s*12\.5rem/)
    expect(styleSource).toMatch(/\.ledger-table \.col-item\s*\{[^}]*overflow-wrap:\s*anywhere/)
    expect(styleSource).toMatch(/\.ledger-table \.col-item\s*\{[^}]*word-break:\s*break-word/)
  })

  it('hides cloud create and upload actions when nobody is signed in', async () => {
    await setup({ signedIn: false, cloud: false })
    expect(view.find('aside')).toHaveLength(1)
    expect(view.text()).not.toContain(t('newTrip'))
    button(t('tripSettings')).props.onClick(); await tick()
    expect(view.text()).not.toContain(t('uploadLocal'))
    expect(session.sync.newTrip).not.toHaveBeenCalled()
    expect(session.sync.uploadLocal).not.toHaveBeenCalled()
  })

  it('keeps mine, language and account reachable from the 1024px trip menu', async () => {
    await setup({ width: 1024 })
    expect(view.find('aside')).toHaveLength(0)
    button(t('tripMenu')).props.onClick(); await tick()
    expect(view.text()).toContain(t('tabMine'))
    expect(view.text()).toContain('English')
    expect(view.text()).toContain(t('signOut'))
  })

  it('shows cloud access in the 1024px trip menu when cloud use is blocked', async () => {
    await setup({ width: 1024, cloud: false, accessStatus: 'suspended' })
    expect(view.find('aside')).toHaveLength(0)
    button(t('tripMenu')).props.onClick(); await tick()
    expect(view.text()).toContain('English')
    expect(view.text()).toContain(t('signOut'))
    expect(view.text()).toContain(t('accessTitle'))
    expect(view.text()).not.toContain(t('newTrip'))
  })

  it('closes trip, account and settings menus on outside click or Escape and restores focus', async () => {
    await setup({ width: 1024 })
    const tripMenu = button(t('tripMenu'))
    tripMenu.props.onClick(); await tick()
    expect(tripMenu.props['aria-expanded']).toBe(true)
    document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
    await tick()
    expect(tripMenu.props['aria-expanded']).toBe(false)
    expect(tripMenu.focused).toBe(true)
    const settings = button(t('tripSettings'))
    settings.props.onClick(); await tick()
    expect(view.text()).toContain(t('uploadLocal'))
    document.dispatchEvent(new Event('pointerdown'))
    await tick()
    expect(settings.props['aria-expanded']).toBe(false)
    expect(settings.focused).toBe(true)
    await setup({ width: 1280 })
    const account = button(t('accountMenu'))
    account.props.onClick(); await tick()
    expect(account.props['aria-expanded']).toBe(true)
    document.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
    await tick()
    expect(account.props['aria-expanded']).toBe(false)
    expect(account.focused).toBe(true)
  })

  it('pins the desktop sidebar to one viewport so language and account stay visible', () => {
    expect(styleSource).toMatch(/\.desktop-app\s*\{[^}]*height:\s*100dvh/)
    expect(styleSource).toMatch(/\.desktop-shell\s*\{[^}]*overflow:\s*hidden/)
    expect(styleSource).toMatch(/\.desktop-sidebar\s*\{[^}]*height:\s*100%/)
    expect(styleSource).toMatch(/\.desktop-sidebar\s*\{[^}]*min-height:\s*0/)
    expect(styleSource).toMatch(/\.desktop-main\s*\{[^}]*overflow-y:\s*auto/)
    expect(desktopSource).toContain('overflow-y-auto')
  })
})
