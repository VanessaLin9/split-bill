import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount, withRender } from './helpers/vueRenderer'
import { formatMoney } from '../src/lib/money'
import { translations } from '../src/config/translation'
import accessSource from '../src/components/AccessScreen.vue?raw'
import bannerSource from '../src/components/AccessBanner.vue?raw'
import entrySource from '../src/components/EntryPage.vue?raw'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'
import invitePageSource from '../src/components/JoinDialog.vue?raw'
import appSource from '../src/App.vue?raw'
import headerSource from '../src/components/MobileHeader.vue?raw'
import menuSource from '../src/components/MenuDialog.vue?raw'
import addSource from '../src/components/AddExpensePanel.vue?raw'
import editSource from '../src/components/EditExpenseDialog.vue?raw'
import expensesSource from '../src/components/ExpensesPanel.vue?raw'
import settlementSource from '../src/components/SettlementPanel.vue?raw'
import membersSource from '../src/components/MembersPanel.vue?raw'
import ratesSource from '../src/components/OfficialRates.vue?raw'
import mineSource from '../src/components/MyAccountPanel.vue?raw'
import syncSource from '../src/components/SyncDialog.vue?raw'
import joinSource from '../src/components/JoinDialog.vue?raw'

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
vi.mock('../src/composable/useCloudSession', () => ({ useCloudSession: (auth, source, { access }) => { session.access = access; return session.sync } }))
vi.mock('../src/lib/fx', async original => ({ ...await original(), fetchOfficialRates: vi.fn().mockRejectedValue(new Error('offline')) }))
let view, source
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); await nextTick() }
const t = key => translations.zh[key]
afterEach(() => { view?.unmount(); source?.endCloudSession(); view = source = null; vi.unstubAllGlobals(); vi.useRealTimers() })
const buttons = () => view.find('button')
const navButtons = () => view.find('button', view.find('nav')[0])
function click(text) {
  const button = buttons().find(button => view.text(button).trim() === text)
  expect(button, text).toBeTruthy(); button.props.onClick()
}
const byLabel = label => buttons().find(button => button.props['aria-label'] === label)
const field = label => [...view.find('input'), ...view.find('select')].find(input => input.props['aria-label'] === label)

async function setup({ configured = true, signedIn = true, cloud = true, role = 'owner', width = 390, height = 844, language = 'zh', localChoice = true, authState = 'ready', accessStatus = 'approved' } = {}) {
  session.initialAccessStatus = accessStatus
  const storage = new Map([['language', language]])
  vi.stubGlobal('localStorage', { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: width, visualViewport: Object.assign(new EventTarget(), { height }) }))
  vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true))
  vi.resetModules()
  source = (await import('../src/composable/useTrip')).useTrip()
  const data = source.getLocalTrip()
  data.trip.name = 'A very long trip name 日本旅行 '.repeat(5)
  source.setCloudTrip(data, vi.fn()); source.setReadOnly(cloud && role === 'viewer')
  session.auth = { configured, user: ref(signedIn ? { uid: 'me', displayName: 'Vanessa', email: 'v@example.com' } : null),
    status: ref(authState), error: ref(''), start: vi.fn(), stop: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }
  session.sync = { activeId: ref(cloud ? data.trip.id : ''), role: ref(role), people: ref([]), myClaimId: ref(''),
    banner: ref(''), join: ref(null), trips: ref([{ id: data.trip.id, name: data.trip.name }, { id: 'second', name: 'Second' }]),
    status: ref(cloud ? 'synced' : 'home'), error: ref(''), dialog: ref(null), busy: ref(false), stop: vi.fn(),
    selectTrip: vi.fn(), newTrip: vi.fn(), uploadLocal: vi.fn(), retry: vi.fn(), leave: vi.fn(), confirmJoin: vi.fn(), retryJoin: vi.fn(), closeJoin: vi.fn(), useLocal: vi.fn(() => { session.sync.join.value = null; session.sync.activeId.value = ''; session.sync.status.value = 'local' }) }
  for (const [path, raw] of [
    ['AccessScreen', accessSource], ['AccessBanner', bannerSource], ['EntryPage', entrySource], ['InAppBrowserNotice', noticeSource], ['EditExpenseDialog', editSource], ['MobileHeader', headerSource], ['MenuDialog', menuSource], ['AddExpensePanel', addSource], ['ExpensesPanel', expensesSource],
    ['SettlementPanel', settlementSource], ['MembersPanel', membersSource], ['OfficialRates', ratesSource], ['MyAccountPanel', mineSource], ['SyncDialog', syncSource], ['JoinDialog', joinSource],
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
    click(t('signIn')); await tick(); expect(view.text()).toContain(t('googleSignIn'))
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
    const headerSignIn = buttons().find(button => view.text(button) === t('signIn'))
    expect(headerSignIn.props.disabled).toBe(false)
    headerSignIn.props.onClick(); await tick()
    const button = buttons().find(button => view.text(button) === t('googleSignIn'))
    expect(button.props.disabled).toBe(false)
    button.props.onClick(); expect(s.auth.signIn).toHaveBeenCalledOnce()
  })
  it('keeps a signed-in removal on cloud home until the user explicitly selects local', async () => {
    const s = await setup()
    s.sync.activeId.value = ''; s.sync.status.value = 'home'; s.sync.banner.value = 'tripRemoved'; await tick()
    expect(view.text()).toContain(t('cloudHome')); expect(view.text()).toContain(t('tripRemoved'))
    expect(view.find('nav')).toHaveLength(0); expect(view.text()).not.toContain('企鵝')
    click(t('newTrip')); expect(s.sync.newTrip).toHaveBeenCalledOnce()
    click(t('switchToLocal')); await tick(); expect(view.find('nav')).toHaveLength(1)
    expect(s.sync.useLocal).toHaveBeenCalledOnce()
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
    click('我的帳務'); await tick(); click('這是我'); await tick()
    expect(view.text()).toContain('成員管理')
    expect(buttons().some(button => view.text(button) === '這是我')).toBe(true)
  })
  it('can save a local expense through log and find its original amount in list', async () => {
    await setup({ configured: false, signedIn: false, cloud: false, width: 375, height: 667 })
    field('金額').props.onInput({ target: { value: '150' } })
    field('付款人').props.onChange({ target: { value: source.members.value[0].id } })
    field('項目說明').props.onInput({ target: { value: 'Lunch' } })
    view.find('input').find(input => input.props.type === 'checkbox').props.onChange()
    await tick()
    view.find('form')[0].props.onSubmit({ preventDefault() {} }); await tick()
    expect(source.expenses.value).toHaveLength(1)
    click('明細'); await tick(); expect(view.text()).toContain('Lunch'); expect(view.text()).toContain('NT$150')
    expect(view.find('nav')[0].parent).toBe(view.find('main')[0].parent)
    window.visualViewport.height = 350; window.visualViewport.dispatchEvent(new Event('resize')); await tick()
    expect(view.find('nav')[0].parent.props.style.height).toBe('350px')
  })
  it('edits from 明細 at 375×667, keeps Save outside the scroll area, and preserves the converted total', async () => {
    await setup({ configured: false, signedIn: false, cloud: false, width: 375, height: 667 })
    source.applyOfficialRates({ rates: { KRW: 0.024 }, fetchedAt: '2026-12-01' })
    const a = source.members.value[0].id
    source.addExpense({ amount: 15000, currency: 'KRW', description: 'Lunch', paidBy: a, sharedWith: [a] })
    click('明細'); await tick()
    expect(view.text()).toContain(formatMoney(15000, 'KRW')); expect(view.text()).toContain('約 NT$360')
    const edit = byLabel(t('editExpense'))
    expect(edit.props.class).toContain('min-h-11'); expect(edit.props.class).toContain('min-w-11')
    edit.props.onClick(); await tick()
    const dialog = view.find('section').find(el => el.props.role === 'dialog')
    expect(dialog).toBeTruthy(); expect(dialog.parent.props.class).toContain('z-40')
    expect(dialog.props.class).toContain('overflow-hidden')
    expect(view.find('div', dialog).some(el => el.props.class?.includes('overflow-y-auto'))).toBe(true)
    expect(field('幣別').props.value).toBe('KRW'); expect(field('金額').props.value).toBe(15000)
    field('幣別').props.onChange({ target: { value: 'TWD' } })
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
    click('明細'); await tick(); byLabel(t('editExpense')).props.onClick(); await tick()
    field('項目說明').props.onInput({ target: { value: 'Draft' } }); await tick()
    const snapshot = JSON.parse(JSON.stringify(source.data.value)); snapshot.trip.name = 'Remote name'
    source.setCloudTrip(snapshot, vi.fn()); await tick()
    expect(field('項目說明').props.value).toBe('Draft'); expect(view.text()).toContain(t('saveChanges'))
  })
  it('hides editing from viewers and closes an open edit on permission loss', async () => {
    const s = await setup()
    const a = source.members.value[0].id
    source.addExpense({ amount: 100, currency: 'TWD', paidBy: a, sharedWith: [a] })
    click('明細'); await tick(); byLabel(t('editExpense')).props.onClick(); await tick()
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
    field('幣別').props.onChange({ target: { value: 'USD' } }); await tick()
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
    expect(!!byLabel(t('accountMenu'))).toBe(!!account)
    expect(buttons().some(button => view.text(button) === t('signIn'))).toBe(s.auth.configured && !s.auth.user.value)
    byLabel(t(account ? 'accountMenu' : 'settings')).props.onClick(); await tick()
    expect(view.find('section')[0].props.role).toBe('dialog')
    expect(view.text()).toContain('語言 · English')
    expect(buttons().some(button => view.text(button) === '登出')).toBe(!!account)
    if (account) { expect(view.text()).toContain('v@example.com'); click('登出'); await tick(); expect(s.auth.signOut).toHaveBeenCalledOnce() }
    else { click('語言 · English'); await tick(); expect(view.text()).toContain('Language'); click('Close') }
  })
  it.each(['owner', 'editor', 'viewer'])('filters trip actions for %s', async role => {
    await setup({ role })
    byLabel(t('myTrips')).props.onClick(); await tick()
    expect(view.text()).toContain('目前旅遊'); expect(view.text()).toContain(source.trip.value.name)
    expect(view.find('input').some(input => input.props.id === 'mobile-trip-name')).toBe(role !== 'viewer')
    for (const key of ['shareTrip', 'restoreDefaults']) expect(buttons().some(button => view.text(button) === t(key))).toBe(role !== 'viewer')
    expect(buttons().some(button => view.text(button) === t('deleteTrip'))).toBe(role === 'owner')
    expect(buttons().some(button => view.text(button) === t('leaveTrip'))).toBe(role !== 'owner')
    for (const key of ['accountMembers', 'newTrip', 'uploadLocal']) expect(view.text()).toContain(t(key))
  })
  it('offers only local-capable trip settings when unconfigured, retaining restore confirmation', async () => {
    await setup({ configured: false, signedIn: false, cloud: false })
    byLabel(t('myTrips')).props.onClick(); await tick()
    for (const key of ['shareTrip', 'accountMembers', 'newTrip', 'uploadLocal', 'deleteTrip']) expect(view.text()).not.toContain(t(key))
    click(t('restoreDefaults')); await tick(); expect(confirm).toHaveBeenCalledWith(t('confirmRestore'))
  })
  it('hides rename and restore during read-only, and forwards existing create/upload actions', async () => {
    const s = await setup(); source.setReadOnly(true); await tick()
    byLabel(t('myTrips')).props.onClick(); await tick()
    expect(view.text()).not.toContain(t('renameTrip')); expect(view.text()).not.toContain(t('restoreDefaults'))
    click(t('newTrip')); await tick(); expect(s.sync.newTrip).toHaveBeenCalledOnce()
    byLabel(t('myTrips')).props.onClick(); await tick(); click(t('uploadLocal')); await tick(); expect(s.sync.uploadLocal).toHaveBeenCalledOnce()
  })
})


it('renders the soft banner, then the denied access screen, and permits local use and reopening access', async () => {
  const s = await setup()
  s.accessNext(null, {}); await tick()
  expect(view.find('nav')).toHaveLength(1); expect(view.text()).toContain(t('accessSoon'))
  s.accessNext({ status: 'pending' }, {}); await tick()
  expect(view.find('nav')).toHaveLength(1); expect(view.text()).toContain(t('accessPending'))
  s.access.markDenied({ code: 'permission-denied' }); await tick()
  expect(view.find('nav')).toHaveLength(0); expect(view.text()).toContain(t('accessPending'))
  expect(view.text()).not.toContain(t('syncError'))
  click(t('tryLocal')); await tick()
  expect(s.sync.useLocal).toHaveBeenLastCalledWith({ preserveInvite: true })
  expect(view.find('nav')).toHaveLength(1)
  byLabel(t('accountMenu')).props.onClick(); await tick(); click(t('accessTitle')); await tick()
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
