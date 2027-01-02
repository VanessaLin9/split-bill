import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount, withRender, selectTrigger, selectOption } from './helpers/vueRenderer'
import { formatMoney } from '../src/lib/money'
import { translations } from '../src/config/translation'
import accessSource from '../src/components/AccessScreen.vue?raw'
import bannerSource from '../src/components/AccessBanner.vue?raw'
import entrySource from '../src/components/EntryPage.vue?raw'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'
import invitePageSource from '../src/components/JoinDialog.vue?raw'
import selectSource from '../src/components/AppSelect.vue?raw'
import removedSource from '../src/components/RemovedTripPage.vue?raw'
import toastSource from '../src/components/ToastHost.vue?raw'
import appSource from '../src/App.vue?raw'
import desktopSource from '../src/components/DesktopLayout.vue?raw'
import mobileSource from '../src/components/MobileLayout.vue?raw'
import headerSource from '../src/components/MobileHeader.vue?raw'
import authButtonSource from '../src/components/AuthButton.vue?raw'
import tripSwitcherSource from '../src/components/TripSwitcher.vue?raw'
import menuSource from '../src/components/MenuDialog.vue?raw'
import clearDataSource from '../src/components/ClearDataDialog.vue?raw'
import addSource from '../src/components/AddExpensePanel.vue?raw'
import editSource from '../src/components/EditExpenseDialog.vue?raw'
import expensesSource from '../src/components/ExpensesPanel.vue?raw'
import settlementSource from '../src/components/SettlementPanel.vue?raw'
import membersSource from '../src/components/MembersPanel.vue?raw'
import ratesSource from '../src/components/OfficialRates.vue?raw'
import mineSource from '../src/components/MyAccountPanel.vue?raw'
import syncSource from '../src/components/SyncDialog.vue?raw'
import joinSource from '../src/components/JoinDialog.vue?raw'
import ticketSource from '../src/components/Ticket.vue?raw'
import circleSource from '../src/components/MemberCircle.vue?raw'
import pickSource from '../src/components/MemberPickRow.vue?raw'
import ledgerSource from '../src/components/DesktopLedger.vue?raw'
import entryCardSource from '../src/components/EntryCard.vue?raw'

const session = vi.hoisted(() => ({ auth: null, sync: null }))
vi.mock('../src/lib/lazyCloudStore', () => ({ lazyCloudStore: {
  subscribeAccess: (uid, next, error) => {
    session.accessNext = next; session.accessError = error
    if (session.initialAccessStatus !== 'loading') next({ status: session.initialAccessStatus }, {})
    return () => {}
  },
  ensureUserDoc: () => Promise.resolve(),
} }))
vi.mock('../src/composable/useAuth', () => ({ useAuth: () => session.auth }))
vi.mock('../src/composable/useCloudSession', () => ({ useCloudSession: (auth, source, { access, onTripDeleted }) => { session.access = access; session.onTripDeleted = onTripDeleted; return session.sync } }))
vi.mock('../src/lib/fx', async original => ({ ...await original(), fetchOfficialRates: vi.fn().mockRejectedValue(new Error('offline')) }))
let view, source
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); await nextTick() }
const t = key => translations.zh[key]
afterEach(() => { view?.unmount(); source?.endCloudSession(); view = source = null; vi.unstubAllGlobals(); vi.useRealTimers() })
const buttons = () => view.find('button')
const navButtons = () => view.find('button', view.find('nav')[0])
function click(text) {
  const button = buttons().find(button => view.text(button).trim() === text || button.props['aria-label'] === text)
  expect(button, text).toBeTruthy(); button.props.onClick()
}
const byLabel = label => buttons().find(button => button.props['aria-label'] === label)
const field = label => [...view.find('input'), ...view.find('button')].find(input => input.props['aria-label'] === label)
const pick = name => view.find('button').find(button => button.props['aria-label'] === name)
async function openExpense(description) {
  const card = view.find('button').find(button => String(button.props.class || '').includes('expense-summary') && (!description || view.text(button).includes(description)))
  expect(card, description || 'expense').toBeTruthy(); card.props.onClick(); await tick()
}
async function openSettings() { byLabel(t('settings')).props.onClick(); await tick() }

async function setup({ configured = true, signedIn = true, cloud = true, role = 'owner', width = 390, height = 844, language = 'zh', localChoice = true, authState = 'ready', accessStatus = 'approved', lastCurrency, baseCurrency = 'TWD' } = {}) {
  session.initialAccessStatus = accessStatus
  const storage = new Map([['language', language], ['split-bill:last-currency', lastCurrency]])
  vi.stubGlobal('localStorage', { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: width, visualViewport: Object.assign(new EventTarget(), { height }) }))
  vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true))
  vi.resetModules()
  source = (await import('../src/composable/useTrip')).useTrip()
  const data = source.getLocalTrip()
  data.trip.baseCurrency = baseCurrency
  data.trip.name = 'A very long trip name 日本旅行 '.repeat(5)
  source.setCloudTrip(data, vi.fn()); source.setReadOnly(cloud && role === 'viewer')
  session.auth = { configured, user: ref(signedIn ? { uid: 'me', displayName: 'Vanessa', email: 'v@example.com' } : null),
    status: ref(authState), error: ref(''), start: vi.fn(), stop: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }
  session.sync = { activeId: ref(cloud ? data.trip.id : ''), role: ref(role), people: ref([]), myClaimId: ref(''),
    removedTrip: ref(null), banner: ref(''), join: ref(null), quotaCount: ref(0), trips: ref([{ id: data.trip.id, name: data.trip.name }, { id: 'second', name: 'Second' }]),
    status: ref(cloud ? 'synced' : 'home'), error: ref(''), dialog: ref(null), busy: ref(false), stop: vi.fn(),
    goHome: vi.fn(() => { session.sync.removedTrip.value = null }), selectTrip: vi.fn(), newTrip: vi.fn(), uploadLocal: vi.fn(), retry: vi.fn(), leave: vi.fn(), confirmJoin: vi.fn(), retryJoin: vi.fn(), closeJoin: vi.fn(), useLocal: vi.fn(() => { session.sync.removedTrip.value = null; session.sync.join.value = null; session.sync.activeId.value = ''; session.sync.status.value = 'local' }) }
  for (const [path, raw] of [
    ['AuthButton', authButtonSource], ['TripSwitcher', tripSwitcherSource], ['AppSelect', selectSource], ['RemovedTripPage', removedSource], ['ToastHost', toastSource], ['AccessScreen', accessSource], ['AccessBanner', bannerSource], ['EntryPage', entrySource], ['InAppBrowserNotice', noticeSource], ['EditExpenseDialog', editSource], ['MobileHeader', headerSource], ['ClearDataDialog', clearDataSource], ['MenuDialog', menuSource], ['AddExpensePanel', addSource], ['ExpensesPanel', expensesSource],
    ['SettlementPanel', settlementSource], ['MembersPanel', membersSource], ['OfficialRates', ratesSource], ['MyAccountPanel', mineSource], ['SyncDialog', syncSource], ['JoinDialog', joinSource],
    ['DesktopLayout', desktopSource], ['MobileLayout', mobileSource],
    ['Ticket', ticketSource], ['MemberCircle', circleSource], ['MemberPickRow', pickSource], ['DesktopLedger', ledgerSource],
    ['EntryCard', entryCardSource],
  ]) {
    const component = (await import(`../src/components/${path}.vue`)).default
    component.render = withRender(component, raw).render
  }
  const App = (await import('../src/App.vue')).default
  view = mount(withRender(App, appSource)); await tick()
  if (configured && !cloud && localChoice) { click(t(signedIn ? 'switchToLocal' : 'tryLocal')); await tick() }
  return session
}

describe('mobile shell and navigation', () => {
  it('does not flash local content during auth checking and returns from local to the login page', async () => {
    const s = await setup({ signedIn: false, cloud: false, localChoice: false, authState: 'loading' })
    expect(view.text()).toContain(t('checkingAuth')); expect(view.find('nav')).toHaveLength(0)
    expect(view.text()).not.toContain('企鵝'); expect(view.text()).not.toContain(t('localTrip'))
    s.auth.status.value = 'ready'; await tick()
    expect(view.text()).toContain(t('googleSignIn')); expect(view.find('nav')).toHaveLength(0)
    click(t('tryLocal')); await tick(); expect(view.find('nav')).toHaveLength(1)
    await openSettings(); click(t('signIn')); await tick(); expect(view.text()).toContain(t('googleSignIn'))
    expect(view.find('nav')).toHaveLength(0); expect(s.auth.signIn).not.toHaveBeenCalled()
  })
  it('waits for a cloud snapshot when switching back from an explicit local session', async () => {
    const s = await setup({ cloud: false })
    expect(view.find('nav')).toHaveLength(1)
    s.sync.activeId.value = 'second'; s.sync.busy.value = true; await tick()
    expect(view.find('nav')).toHaveLength(0); expect(view.text()).toContain(t('cloudLoading'))
    expect(field('金額')).toBeUndefined()
    s.sync.busy.value = false; s.sync.status.value = 'synced'; await tick()
    expect(view.find('nav')).toHaveLength(1)
  })
  it('enables sign-in after the eight-second auth timeout', async () => {
    vi.useFakeTimers()
    const s = await setup({ signedIn: false, cloud: false, localChoice: false, authState: 'loading' })
    await vi.advanceTimersByTimeAsync(8000); await tick()
    expect(view.text()).toContain(t('googleSignIn')); expect(view.find('nav')).toHaveLength(0)
    click(t('tryLocal')); await tick()
    await openSettings()
    const headerSignIn = buttons().find(button => view.text(button) === t('signIn'))
    expect(headerSignIn.props.disabled).toBe(false)
    headerSignIn.props.onClick(); await tick()
    const button = buttons().find(button => view.text(button) === t('googleSignIn'))
    expect(button.props.disabled).toBe(false)
    button.props.onClick(); expect(s.auth.signIn).toHaveBeenCalledOnce()
  })
  it('shows a named removal page, offers cloud/local choices and clears it on local choice', async () => {
    const s = await setup()
    s.sync.activeId.value = ''; s.sync.status.value = 'home'
    s.sync.removedTrip.value = { id: source.trip.value.id, name: 'Tokyo' }; await tick()
    expect(view.text()).toContain(t('tripRemovedNamed').replace('{name}', 'Tokyo'))
    expect(view.text()).toContain(t('tripRemovedHelp')); expect(view.text()).toContain('Second')
    expect(view.find('nav')).toHaveLength(0); expect(field('金額')).toBeUndefined()
    expect(s.sync.selectTrip).not.toHaveBeenCalled()
    click('Second'); expect(s.sync.selectTrip).toHaveBeenCalledWith('second')
    click(t('newTrip')); expect(s.sync.newTrip).toHaveBeenCalledOnce()
    const local = view.find('button').find(button => view.text(button).startsWith(t('localTrip') + ' ·'))
    local.props.onClick(); await tick(); expect(view.find('nav')).toHaveLength(1)
    expect(s.sync.useLocal).toHaveBeenCalledOnce(); expect(s.sync.removedTrip.value).toBeNull()
  })
  it('mounts a translated, dismissible deletion toast over the newly selected trip', async () => {
    vi.useFakeTimers()
    const s = await setup()
    s.sync.activeId.value = 'second'; s.onTripDeleted('Tokyo'); await tick()
    expect(view.text()).toContain('旅程 Tokyo 已刪除'); expect(view.text()).not.toContain(t('tripRemovedTitle'))
    expect(view.find('nav')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(4000); await tick()
    expect(view.text()).not.toContain('旅程 Tokyo 已刪除')
  })
  it.each(['TWD', 'USD', 'KRW'])('defaults new expenses to trip base %s despite a global last currency', async baseCurrency => {
    const s = await setup({ cloud: false, baseCurrency, lastCurrency: 'KRW' })
    expect(view.text(field('幣別'))).toContain(baseCurrency)
    await selectOption(view, '幣別', 'JPY')
    s.sync.activeId.value = 'second'; await tick()
    expect(view.text(field('幣別'))).toContain(baseCurrency)
    expect(source.trip.value.baseCurrency).toBe(baseCurrency)
  })
  it('returns the new-expense form to TWD after submitting a foreign-currency expense', async () => {
    await setup({ cloud: false, lastCurrency: 'KRW' })
    source.applyOfficialRates({ rates: { KRW: 0.024 }, fetchedAt: '2026-12-01' }); await tick()
    await selectOption(view, '幣別', 'KRW')
    field('金額').props.onInput({ target: { value: '15000' } })
    pick(source.members.value[0].name).props.onClick()
    view.find('button').find(button => button.props.role === 'checkbox').props.onClick(); await tick()
    view.find('form')[0].props.onSubmit({ preventDefault() {} }); await tick()
    expect(source.expenses.value[0].currency).toBe('KRW'); expect(view.text(field('幣別'))).toContain('TWD')
  })

  it.each([
    { width: 375, height: 667, language: 'zh' }, { width: 390, height: 844, language: 'zh' },
    { width: 375, height: 667, language: 'en' }, { width: 390, height: 844, language: 'en' },
  ])('orders five short tabs with amount first at %o', async ({ width, height, language }) => {
    await setup({ role: 'editor', language, width, height })
    const tr = key => translations[language][key]
    expect(navButtons().map(button => view.text(button))).toEqual(['tabAdd', 'tabExpenses', 'tabSettlement', 'tabMembers', 'tabMine'].map(tr))
    expect(navButtons()[0].props['aria-current']).toBe('page')
    expect(view.find('main')[0].props.class).toContain('min-h-0')
    expect(view.find('main')[0].props.class).toContain('overflow-y-auto')
    expect(view.find('input').some(input => input.props['aria-label'] === tr('amount'))).toBe(true)
    expect(view.text()).not.toContain(tr('totalExpenses'))
    expect(view.text()).not.toContain(tr('memberManagement'))
    expect(view.find('details')[0].props.open).toBeUndefined()
  })
  it.each([{ configured: false, signedIn: false, cloud: false }, { signedIn: false, cloud: false }, { cloud: false }])('offers four local tabs for %o', async options => {
    await setup(options)
    expect(navButtons().map(button => view.text(button))).toEqual(['記帳', '明細', '結算', '成員'])
    expect(view.text()).toContain('本機')
  })
  it('hides log for viewers and falls back when permissions change', async () => {
    const s = await setup()
    expect(field('金額')).toBeTruthy()
    s.sync.role.value = 'viewer'; source.setReadOnly(true); await tick()
    expect(navButtons().map(button => view.text(button))).toEqual(['明細', '結算', '成員', '我的帳務'])
    expect(navButtons()[0].props['aria-current']).toBe('page')
    expect(field('金額')).toBeUndefined()
    click('我的帳務'); await tick(); click('前往成員頁認領'); await tick()
    expect(view.text()).toContain('成員 3')
    expect(buttons().some(button => view.text(button) === '認領')).toBe(true)
  })
  it('can save a local expense through log and find its original amount in list', async () => {
    await setup({ configured: false, signedIn: false, cloud: false, width: 375, height: 667 })
    field('金額').props.onInput({ target: { value: '150' } })
    pick(source.members.value[0].name).props.onClick()
    field('項目說明').props.onInput({ target: { value: 'Lunch' } })
    view.find('button').find(button => button.props.role === 'checkbox').props.onClick()
    await tick()
    view.find('form')[0].props.onSubmit({ preventDefault() {} }); await tick()
    expect(source.expenses.value).toHaveLength(1)
    click('明細'); await tick(); expect(view.text()).toContain('Lunch'); expect(view.text()).toContain('NT$150')
    expect(view.find('nav')[0].parent).toBe(view.find('main')[0].parent)
    window.visualViewport.height = 350; window.visualViewport.dispatchEvent(new Event('resize')); await tick()
    const shell = view.find('div').find(el => String(el.props.class || '').includes('mobile-app'))
    expect(shell.props.style.height).toBe('350px')
    expect(view.find('nav')[0].parent.props.style?.height).toBeUndefined()
  })
  it('edits from 明細 at 375×667, keeps Save outside the scroll area, and preserves the converted total', async () => {
    await setup({ configured: false, signedIn: false, cloud: false, width: 375, height: 667 })
    source.applyOfficialRates({ rates: { KRW: 0.024 }, fetchedAt: '2026-12-01' })
    const a = source.members.value[0].id
    source.addExpense({ amount: 15000, currency: 'KRW', description: 'Lunch', paidBy: a, sharedWith: [a] })
    click('明細'); await tick()
    expect(view.text()).toContain(formatMoney(15000, 'KRW')); expect(view.text()).toContain('約 NT$360')
    await openExpense('Lunch')
    const edit = byLabel(t('editExpense'))
    expect(edit.props.class).toContain('min-h-11'); expect(edit.props.class).toContain('min-w-11')
    edit.props.onClick(); await tick()
    const dialog = view.find('section').find(el => el.props.role === 'dialog')
    expect(dialog).toBeTruthy(); expect(dialog.parent.props.class).toContain('z-40')
    expect(dialog.props.class).toContain('overflow-hidden')
    expect(view.find('div', dialog).some(el => el.props.class?.includes('overflow-y-auto'))).toBe(true)
    expect(view.text(field('幣別'))).toContain('KRW'); expect(field('金額').props.value).toBe(15000)
    await selectOption(view, '幣別', 'TWD')
    field('項目說明').props.onInput({ target: { value: 'Updated dinner' } }); await tick()
    window.visualViewport.height = 350; window.visualViewport.dispatchEvent(new Event('resize')); await tick()
    expect(dialog.parent.props.style.height).toBe('350px')
    const save = buttons().find(el => view.text(el) === t('saveChanges'))
    expect(save.parent.props.class).toContain('shrink-0')
    expect(save.parent.parent.props.class).toContain('min-h-0')
    view.find('form')[0].props.onSubmit({ preventDefault() {} }); await tick()
    expect(view.find('section').some(el => el.props.role === 'dialog')).toBe(false)
    expect(view.text()).toContain('Updated dinner'); expect(view.text()).toContain('NT$15,000')
    expect(source.expenses.value[0]).toMatchObject({ currency: 'TWD', fxRate: 1, amountInBase: 15000 })
    click('結算'); await tick(); expect(view.text()).not.toContain('約合')
    source.updateExpense(source.expenses.value[0].id, { currency: 'KRW' }); await tick()
    expect(view.text()).toContain('約合 NT$360')
  })
  it('keeps a cloud edit draft open when a same-trip snapshot arrives', async () => {
    await setup()
    const a = source.members.value[0].id
    source.addExpense({ amount: 100, currency: 'TWD', description: 'Original', paidBy: a, sharedWith: [a] })
    click('明細'); await tick(); await openExpense('Original'); byLabel(t('editExpense')).props.onClick(); await tick()
    field('項目說明').props.onInput({ target: { value: 'Draft' } }); await tick()
    const snapshot = JSON.parse(JSON.stringify(source.data.value)); snapshot.trip.name = 'Remote name'
    source.setCloudTrip(snapshot, vi.fn()); await tick()
    expect(field('項目說明').props.value).toBe('Draft'); expect(view.text()).toContain(t('saveChanges'))
  })
  it('hides editing from viewers and closes an open edit on permission loss', async () => {
    const s = await setup()
    const a = source.members.value[0].id
    source.addExpense({ amount: 100, currency: 'TWD', paidBy: a, sharedWith: [a] })
    click('明細'); await tick(); await openExpense(); byLabel(t('editExpense')).props.onClick(); await tick()
    expect(view.text()).toContain(t('saveChanges'))
    s.sync.role.value = 'viewer'; source.setReadOnly(true); await tick()
    expect(byLabel(t('editExpense'))).toBeUndefined(); expect(view.text()).not.toContain(t('saveChanges'))
  })
  it('updates data, title, role and tabs together on a trip snapshot and returns to login on sign-out', async () => {
    const s = await setup()
    byLabel(t('myTrips')).props.onClick(); await tick()
    click('Second'); await tick(); expect(s.sync.selectTrip).toHaveBeenCalledWith('second')
    s.sync.busy.value = true; s.sync.activeId.value = 'second'; source.setReadOnly(true); await tick()
    expect(field('金額')).toBeUndefined(); expect(view.text()).toContain(t('cloudLoading'))
    const data = source.getLocalTrip(); data.trip.id = 'second'; data.trip.name = 'Second'; data.trip.members = [{ id: 'b', name: 'Bob' }]
    source.setCloudTrip(data, vi.fn()); s.sync.role.value = 'viewer'; s.sync.busy.value = false; await tick()
    expect(view.text()).not.toContain('A very long trip'); expect(navButtons().some(button => view.text(button) === '記帳')).toBe(false)
    click('成員'); await tick(); expect(view.text()).toContain('Bob')
    click('我的帳務'); await tick()
    s.auth.user.value = null; s.sync.activeId.value = ''; s.sync.status.value = 'local'; source.endCloudSession(); await tick()
    expect(view.find('nav')).toHaveLength(0)
    expect(view.text()).not.toContain('Second'); expect(view.text()).not.toContain('Bob'); expect(view.text()).toContain(t('googleSignIn'))
  })
  it('shows foreign FX failures and refresh in the form, without changing amount entry', async () => {
    const s = await setup()
    source.trip.value.fxRates.USD = { rate: 32, source: 'official' }
    await selectOption(view, '幣別', 'USD'); await tick()
    expect(view.text()).toContain('1 USD = 32 TWD')
    expect(view.text()).toContain(t('ratesUnavailable'))
    const refresh = buttons().find(button => view.text(button) === t('refreshRates'))
    refresh.props.onClick(); await tick(); expect(view.text()).toContain(t('ratesUnavailable'))
    source.trip.value.fxRates = {}; await tick()
    expect(view.text()).toContain(t('noRateForExpense'))
    expect(buttons().find(button => button.props.type === 'submit').props.disabled).toBe(true)
    s.sync.role.value = 'viewer'; source.setReadOnly(true); await tick()
    click('成員'); await tick(); expect(view.find('input')).toHaveLength(0)
  })
  it('shows invitation login and retry on a full page without mobile navigation', async () => {
    const s = await setup({ signedIn: false, cloud: false })
    s.sync.join.value = { state: 'logged-out' }; await tick()
    expect(view.text()).toContain(t('joinLoggedOut')); click(t('googleSignIn')); expect(s.auth.signIn).toHaveBeenCalledOnce()
    s.sync.join.value = { state: 'joining', tripName: 'Invited', role: 'viewer' }; await tick()
    expect(view.text()).toContain('Invited'); expect(s.sync.confirmJoin).not.toHaveBeenCalled()
    s.sync.join.value = { state: 'offline' }; await tick(); click(t('retrySync')); expect(s.sync.retryJoin).toHaveBeenCalledOnce()
    expect(view.find('nav')).toHaveLength(0)
    click(t('switchToLocal')); await tick(); expect(s.sync.useLocal).toHaveBeenCalled()
    expect(view.find('nav')).toHaveLength(1)
  })
  it('keeps sync errors and retry readable without a normal status row', async () => {
    const s = await setup()
    expect(view.text()).not.toContain(t('synced'))
    s.sync.status.value = 'error'; s.sync.error.value = 'unavailable'; await tick()
    expect(view.text()).toContain('unavailable'); click('重試'); expect(s.sync.retry).toHaveBeenCalledOnce()
    s.sync.status.value = 'offline'; await tick(); expect(view.text()).toContain(t('offline'))
  })
})

describe('mobile trip and account menus', () => {
  it.each([
    { configured: false, signedIn: false, cloud: false },
    { signedIn: false, cloud: false }, { cloud: false }, { role: 'owner' }, { role: 'editor' }, { role: 'viewer' },
  ])('keeps language reachable and filters account controls for %o', async options => {
    const s = await setup(options)
    const account = s.auth.configured && s.auth.user.value
    expect(byLabel(t('settings'))).toBeTruthy()
    expect(buttons().some(button => view.text(button) === t('signIn'))).toBe(false)
    byLabel(t('settings')).props.onClick(); await tick()
    expect(view.find('section')[0].props.role).toBe('dialog')
    expect(view.text()).toContain('語言 · English')
    expect(buttons().some(button => view.text(button) === t('signIn'))).toBe(s.auth.configured && !s.auth.user.value)
    expect(buttons().some(button => view.text(button) === '登出')).toBe(!!account)
    if (account) { expect(view.text()).toContain('v@example.com'); click('登出'); await tick(); expect(s.auth.signOut).toHaveBeenCalledOnce() }
    else { click('語言 · English'); await tick(); expect(view.text()).toContain('Language'); click('Close') }
  })
  it.each(['owner', 'editor', 'viewer'])('filters trip actions for %s', async role => {
    await setup({ role })
    byLabel(t('myTrips')).props.onClick(); await tick()
    expect(view.text()).toContain(source.trip.value.name)
    expect(view.find('button').some(button => button.props['aria-current'] === 'true')).toBe(true)
    if (role !== 'viewer') { click(t('renameTrip')); await tick() }
    expect(view.find('input').some(input => input.props.id === 'mobile-trip-name')).toBe(role !== 'viewer')
    expect(buttons().some(button => view.text(button).trim() === t('shareTrip'))).toBe(role !== 'viewer')
    expect(buttons().some(button => view.text(button).trim() === t('clearAllData'))).toBe(role === 'owner')
    expect(buttons().some(button => view.text(button).trim() === t('deleteTrip'))).toBe(role === 'owner')
    if (role === 'owner') {
      for (const label of [t('clearAllData'), t('deleteTrip')]) {
        expect(buttons().find(button => view.text(button).trim() === label).props.class).toContain('is-danger')
      }
    }
    expect(buttons().some(button => view.text(button).trim() === t('leaveTrip'))).toBe(role !== 'owner')
    for (const key of ['accountMembers', 'newTrip', 'uploadLocal']) expect(view.text()).toContain(t(key))
  })
  it('offers only local-capable trip settings when unconfigured, requiring typed confirmation to clear data', async () => {
    await setup({ configured: false, signedIn: false, cloud: false })
    byLabel(t('myTrips')).props.onClick(); await tick()
    for (const key of ['shareTrip', 'accountMembers', 'newTrip', 'uploadLocal', 'deleteTrip']) expect(view.text()).not.toContain(t(key))
    const before = JSON.stringify(source.data.value)
    click(t('clearAllData')); await tick()
    expect(view.text()).toContain(t('confirmClearAllData'))
    expect(buttons().find(button => button.props.type === 'submit').props.disabled).toBe(true)
    expect(JSON.stringify(source.data.value)).toBe(before)
    expect(confirm).not.toHaveBeenCalled()
  })
  it('hides rename and clear data during read-only, and forwards existing create/upload actions', async () => {
    const s = await setup(); source.setReadOnly(true); await tick()
    byLabel(t('myTrips')).props.onClick(); await tick()
    expect(view.text()).not.toContain(t('renameTrip')); expect(view.text()).not.toContain(t('clearAllData'))
    click(t('newTrip')); await tick(); expect(s.sync.newTrip).toHaveBeenCalledOnce()
    byLabel(t('myTrips')).props.onClick(); await tick(); click(t('uploadLocal')); await tick(); expect(s.sync.uploadLocal).toHaveBeenCalledOnce()
  })
})


it('renders the soft banner, then the denied access screen, and permits local use and reopening access', async () => {
  const s = await setup()
  s.accessNext(null, {}); await tick()
  expect(view.find('nav')).toHaveLength(1); expect(view.text()).toContain(t('accessSoon'))
  const shell = view.find('div').find(el => String(el.props.class || '').includes('mobile-app'))
  expect(shell.props.style.height).toBe('844px')
  expect(view.find('aside').some(el => view.text(el).includes(t('accessSoon')))).toBe(true)
  s.accessNext({ status: 'pending' }, {}); await tick()
  expect(view.find('nav')).toHaveLength(1); expect(view.text()).toContain(t('accessPending'))
  s.access.markDenied({ code: 'permission-denied' }); await tick()
  expect(view.find('nav')).toHaveLength(0); expect(view.text()).toContain(t('accessPending'))
  expect(view.text()).not.toContain(t('syncError'))
  click(t('tryLocal')); await tick()
  expect(s.sync.useLocal).toHaveBeenLastCalledWith({ preserveInvite: true })
  expect(view.find('nav')).toHaveLength(1)
  byLabel(t('settings')).props.onClick(); await tick(); click(t('accessTitle')); await tick()
  expect(view.find('nav')).toHaveLength(0); expect(view.text()).toContain(t('accessPending'))
})

it.each([false, true])('shows loading without an access screen while signed in (active trip: %s)', async cloud => {
  const s = await setup({ cloud, localChoice: false, accessStatus: 'loading' })
  expect(s.access.cloudUser.value).toBeNull(); expect(s.access.blocked.value).toBe(false)
  expect(view.text()).toContain(t('cloudLoading'))
  expect(view.text()).not.toContain(t('accessTitle'))
  expect(buttons()).toHaveLength(0); expect(view.find('nav')).toHaveLength(0)
  s.sync.join.value = { state: 'access' }; await tick()
  expect(view.text()).toContain(t('cloudLoading')); expect(buttons()).toHaveLength(0)
  s.sync.join.value = null; s.accessNext({ status: 'approved' }, {}); await tick()
  expect(view.text()).not.toContain(t('cloudLoading'))
  expect(view.text()).toContain(cloud ? t('tabAdd') : t('cloudHome'))
})

it('keeps a read error in the retry banner until denied, then shows the full access screen', async () => {
  const s = await setup()
  s.accessError({ code: 'permission-denied' }); await tick()
  expect(view.find('nav')).toHaveLength(1); expect(view.find('aside')).toHaveLength(1)
  expect(view.text()).toContain(t('accessError'))
  expect(view.find('section').some(section => section.props['aria-label'] === t('accessTitle'))).toBe(false)
  s.initialAccessStatus = 'loading'
  click(t('retrySync')); await tick()
  expect(s.access.status.value).toBe('loading'); expect(view.text()).toContain(t('cloudLoading'))
  expect(buttons()).toHaveLength(0)
  s.accessError({ code: 'unavailable' }); s.access.markDenied({ code: 'permission-denied' }); await tick()
  expect(view.find('aside')).toHaveLength(0); expect(view.find('nav')).toHaveLength(0)
  expect(view.text()).toContain(t('accessTitle')); expect(view.text()).toContain(t('accessError'))
  expect(buttons().map(button => view.text(button))).toEqual([t('retrySync'), t('tryLocal'), t('signOut')])
})


describe('clear all data permissions and execution', () => {
  it.each([390, 1280])('shows clear data only to the cloud owner at width %s', async width => {
    const s = await setup({ width })
    if (width < 1024) { byLabel(t('myTrips')).props.onClick(); await tick() }
    else { byLabel(t('tripSettings')).props.onClick(); await tick() }
    expect(buttons().some(button => view.text(button).trim() === t('clearAllData'))).toBe(true)
    for (const role of ['editor', 'viewer', 'member']) {
      s.sync.role.value = role; await tick()
      expect(view.text()).not.toContain(t('clearAllData'))
    }
  })

  it.each([true, false])('clears only after matching and submitting the dialog (cloud: %s)', async cloud => {
    await setup({ cloud, configured: cloud, signedIn: cloud })
    source.addMember('Keep until confirmed')
    const memberId = source.members.value[0].id
    source.addExpense({ amount: 100, paidBy: memberId, description: 'meal', sharedWith: [memberId], currency: 'TWD' })
    const before = JSON.stringify(source.data.value)
    byLabel(t('myTrips')).props.onClick(); await tick(); click(t('clearAllData')); await tick()
    const submit = () => view.find('form').find(form => form.children.some(child => view.text(child).includes(t('confirmClearAllData'))))
    // Even programmatic submit must recheck the typed confirmation.
    submit().props.onSubmit({ preventDefault() {} }); await tick()
    expect(JSON.stringify(source.data.value)).toBe(before)
    field(t('clearDataInput')).props.onInput({ target: { value: source.trip.value.name.trim() + '!' } }); await tick()
    expect(buttons().find(button => button.props.type === 'submit').props.disabled).toBe(true)
    expect(JSON.stringify(source.data.value)).toBe(before)
    field(t('clearDataInput')).props.onInput({ target: { value: '  ' + source.trip.value.name.trim() + '  ' } }); await tick()
    expect(buttons().find(button => button.props.type === 'submit').props.disabled).toBe(false)
    expect(JSON.stringify(source.data.value)).toBe(before)
    submit().props.onSubmit({ preventDefault() {} }); await tick()
    expect(source.members.value.some(member => member.name === 'Keep until confirmed')).toBe(false)
    expect(source.expenses.value).toEqual([])
    expect(view.text()).toContain(t('clearDataSuccess'))
    expect(field(t('clearDataInput'))).toBeUndefined()
  })

  it.each(['role', 'trip', 'name', 'readOnly', 'account'])('invalidates a pending confirmation after a change of %s', async change => {
    const s = await setup()
    source.addMember('Keep')
    byLabel(t('myTrips')).props.onClick(); await tick(); click(t('clearAllData')); await tick()
    const name = source.trip.value.name.trim()
    field(t('clearDataInput')).props.onInput({ target: { value: name } }); await tick()
    const staleSubmit = view.find('form').find(form => view.text(form).includes(t('confirmClearAllData'))).props.onSubmit
    if (change === 'role') s.sync.role.value = 'editor'
    if (change === 'trip') s.sync.activeId.value = 'second'
    if (change === 'name') source.renameTrip('Renamed')
    if (change === 'readOnly') source.setReadOnly(true)
    if (change === 'account') s.auth.user.value = { uid: 'someone-else' }
    await tick()
    expect(field(t('clearDataInput'))).toBeUndefined()
    staleSubmit({ preventDefault() {} }); await tick()
    expect(source.members.value.some(member => member.name === 'Keep')).toBe(true)
  })
})

it.each([390, 1024])('shows 10/10 next to cloud creation controls at width %s and exempts the verified admin', async width => {
  const s = await setup({width})
  s.sync.trips.value = Array.from({length:10}, (_, i) => ({id:`owned-${i}`, name:`Trip ${i}`, ownerUid:'me'}))
  await tick()
  if (width < 768) { byLabel(t('myTrips')).props.onClick(); await tick() }
  expect(view.text()).toContain('10/10'); expect(view.text()).toContain('請先刪除')
  expect(buttons().find(button => view.text(button).includes(t('newTrip'))).props.disabled).toBe(true)
  s.auth.user.value.email = 'vanessa7591@gmail.com'; s.auth.user.value.emailVerified = true
  await tick()
  expect(view.text()).not.toContain('10/10')
  expect(buttons().find(button => view.text(button).includes(t('newTrip'))).props.disabled).toBe(false)
})

describe('mobile redesign interactions', () => {
  it('exposes payer as a radio group and participants as checkboxes with 44px targets', async () => {
    await setup({ cloud: false })
    const payer = view.find('div').find(el => el.props.role === 'radiogroup')
    const group = view.find('div').find(el => el.props.role === 'group' && el.props['aria-label'] === t('participants'))
    expect(payer.props['aria-label']).toBe(t('payer'))
    expect(group).toBeTruthy()
    const radios = view.find('button').filter(button => button.props.role === 'radio')
    const checks = view.find('button').filter(button => button.props.role === 'checkbox')
    expect(radios).toHaveLength(3); expect(checks).toHaveLength(3)
    expect(radios.every(button => String(button.props.class).includes('member-pick-item'))).toBe(true)
    radios[0].props.onClick(); await tick()
    expect(radios[0].props['aria-checked']).toBe('true')
    checks[0].props.onClick(); await tick()
    expect(checks[0].props['aria-checked']).toBe('true')
    expect(view.text()).toContain(source.members.value[0].name)
  })
  it('shows an em dash for the per-person amount until amount and participants exist', async () => {
    await setup({ cloud: false })
    expect(view.text()).toContain(t('perPerson'))
    expect(view.text()).toContain(t('noShare'))
    field('金額').props.onInput({ target: { value: '1200' } }); await tick()
    expect(view.text()).toContain(t('noShare'))
    view.find('button').filter(button => button.props.role === 'checkbox').forEach(button => button.props.onClick())
    await tick()
    expect(view.text()).toContain('NT$400')
  })
  it('does not submit, save or add a member while IME composition is confirming with Enter', async () => {
    await setup({ cloud: false })
    field('金額').props.onInput({ target: { value: '150' } })
    pick(source.members.value[0].name).props.onClick()
    view.find('button').find(button => button.props.role === 'checkbox').props.onClick()
    field('項目說明').props.onInput({ target: { value: 'Lunch' } })
    const composing = { key: 'Enter', isComposing: true, preventDefault: vi.fn() }
    view.find('form')[0].props.onKeydown(composing)
    expect(composing.preventDefault).toHaveBeenCalled()
    await tick()
    expect(source.expenses.value).toHaveLength(0)
    click('成員'); await tick()
    const input = view.find('input').find(el => el.props['aria-label'] === t('memberName'))
    input.props.onInput({ target: { value: '新人' } })
    input.props.onKeydown({ key: 'Enter', keyCode: 229, preventDefault: vi.fn() })
    await tick()
    expect(source.members.value.some(member => member.name === '新人')).toBe(false)
  })
  it('keeps typed log values after switching currency and tabs', async () => {
    await setup({ cloud: false })
    field('金額').props.onInput({ target: { value: '88' } })
    field('項目說明').props.onInput({ target: { value: 'Keep me' } })
    await selectOption(view, '幣別', 'USD'); await tick()
    click('明細'); await tick(); click('記帳'); await tick()
    expect(field('金額').props.value).toBe('88')
    expect(field('項目說明').props.value).toBe('Keep me')
    expect(view.text(field('幣別'))).toContain('USD')
  })
  it('shows the empty expenses card and lets editors jump back to log', async () => {
    await setup({ configured: false, signedIn: false, cloud: false })
    click('明細'); await tick()
    expect(view.text()).toContain(t('noExpenses'))
    expect(view.text()).toContain(t('emptyExpensesHint'))
    click(t('addExpense')); await tick()
    expect(field('金額')).toBeTruthy()
  })
  it('hides the empty-state add button for viewers', async () => {
    const s = await setup()
    s.sync.role.value = 'viewer'; source.setReadOnly(true); await tick()
    expect(view.text()).toContain(t('noExpenses'))
    expect(buttons().some(button => view.text(button) === t('addExpense'))).toBe(false)
  })
})
