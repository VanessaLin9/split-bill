import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick, ref } from 'vue'
import { mount, withRender, selectTrigger, selectOption } from './helpers/vueRenderer'
import entrySource from '../src/components/EntryPage.vue?raw'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'
import invitePageSource from '../src/components/JoinDialog.vue?raw'
import selectSource from '../src/components/AppSelect.vue?raw'
import removedSource from '../src/components/RemovedTripPage.vue?raw'
import toastSource from '../src/components/ToastHost.vue?raw'
import appSource from '../src/App.vue?raw'
import desktopSource from '../src/components/DesktopLayout.vue?raw'
import mobileSource from '../src/components/MobileLayout.vue?raw'
import panelSource from '../src/components/MyAccountPanel.vue?raw'
import ticketSource from '../src/components/Ticket.vue?raw'
import circleSource from '../src/components/MemberCircle.vue?raw'

const session = vi.hoisted(() => ({ auth: null, sync: null }))
vi.mock('../src/lib/lazyCloudStore', () => ({ lazyCloudStore: {
  subscribeAccess: (uid, next) => { next({ status: 'approved' }, {}); return () => {} },
  ensureUserDoc: () => Promise.resolve(),
} }))
vi.mock('../src/composable/useAuth', () => ({ useAuth: () => session.auth }))
vi.mock('../src/composable/useCloudSession', () => ({ useCloudSession: () => session.sync }))
vi.mock('../src/lib/fx', async original => ({ ...await original(), fetchOfficialRates: vi.fn().mockRejectedValue(new Error('offline')) }))
vi.mock('../src/components/MembersPanel.vue', () => ({ default: { render: () => h('p', 'Members stub') } }))
vi.mock('../src/components/AddExpensePanel.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/ExpensesPanel.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/OfficialRates.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/AuthButton.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/SyncDialog.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/MobileHeader.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/TripSwitcher.vue', () => ({ default: { render: () => null } }))
vi.mock('../src/components/SettlementPanel.vue', () => ({ default: {
  props: ['displayCurrency'], emits: ['update:displayCurrency'],
  render() { return h('select', { 'data-testid': 'settlement-currency', value: this.displayCurrency,
    onChange: event => this.$emit('update:displayCurrency', event.target.value) }) },
} }))
let view, source
afterEach(() => { view?.unmount(); source?.endCloudSession(); view = source = null; vi.unstubAllGlobals() })
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); await nextTick() }

async function setup({ configured = true, loggedIn = true, cloud = true, claim = true, width = 390, allClaimed = false } = {}) {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: width }))
  vi.resetModules()
  source = (await import('../src/composable/useTrip')).useTrip()
  const data = source.getLocalTrip(), id = data.trip.members[0].id
  data.trip.fxRates = { USD: { rate: 32, source: 'official' } }
  data.trip.expenses = [{ id: 'expense', amount: 320, amountInBase: 320, currency: 'TWD', paidBy: id,
    sharedWith: data.trip.members.map(member => member.id) }]
  if (allClaimed) data.trip.members = data.trip.members.map((member, i) => ({ ...member, claimedBy: 'other-' + i }))
  source.setCloudTrip(data, vi.fn())
  source.setReadOnly(true)
  session.auth = { configured, user: ref(loggedIn ? { uid: 'viewer' } : null), status: ref('ready'), error: ref(''), start: vi.fn(), stop: vi.fn() }
  session.sync = { activeId: ref(cloud ? data.trip.id : ''), role: ref('viewer'), people: ref([]), myClaimId: ref(claim ? id : ''),
    banner: ref(''), join: ref(null), quotaCount: ref(0), trips: ref([]), status: ref(cloud ? 'synced' : 'home'), error: ref(''), dialog: ref(null), busy: ref(false), stop: vi.fn(), useLocal: vi.fn(() => { session.sync.activeId.value = ''; session.sync.status.value = 'local' }) }
  const Panel = (await import('../src/components/MyAccountPanel.vue')).default
  Panel.render = withRender(Panel, panelSource).render
  for (const [name, raw] of [['AppSelect', selectSource], ['RemovedTripPage', removedSource], ['ToastHost', toastSource], ['EntryPage', entrySource], ['InAppBrowserNotice', noticeSource], ['JoinDialog', invitePageSource], ['DesktopLayout', desktopSource], ['MobileLayout', mobileSource], ['Ticket', ticketSource], ['MemberCircle', circleSource]]) {
    const component = (await import(`../src/components/${name}.vue`)).default
    component.render = withRender(component, raw).render
  }
  const App = (await import('../src/App.vue')).default
  view = mount(withRender(App, appSource))
  await tick()
  const click = text => {
    const button = view.find('button').find(button => view.text(button) === text)
    expect(button, text).toBeTruthy(); button.props.onClick()
  }
  if (configured && (!loggedIn || !cloud)) { click(loggedIn ? '改用本機版本' : '先用本機版本'); await tick() }
  return { ...session, click }
}

describe('conditional account view in App', () => {
  it('shows four compact mobile tabs to a claimed cloud viewer', async () => {
    const s = await setup()
    expect(view.find('button').filter(button => button.props.class?.includes('h-14'))).toHaveLength(4)
    s.click('我的帳務'); await tick()
    expect(view.text()).toContain('我的總付款')
    expect(view.find('article')).toHaveLength(1)
    expect(view.find('button').filter(button => view.text(button) === '認領')).toHaveLength(0)
  })
  it('keeps the account tab for an unclaimed user and takes the prompt to members', async () => {
    const s = await setup({ claim: false })
    s.click('我的帳務'); await tick()
    expect(view.text()).toContain('還沒認領分帳成員。請到成員頁認領後查看個人帳務。')
    s.click('前往成員頁認領'); await tick()
    expect(view.text()).toContain('Members stub')
    expect(view.text()).not.toContain('還沒認領分帳成員')
  })
  it('omits the claim link when every member is claimed', async () => {
    const s = await setup({ claim: false, allClaimed: true })
    s.click('我的帳務'); await tick()
    expect(view.text()).toContain('目前無法認領分帳成員')
    expect(view.text()).not.toContain('前往成員頁認領')
  })
  it('scrolls the desktop hint to the members panel for an unclaimed viewer', async () => {
    const scrollIntoView = vi.fn(), getElementById = vi.fn(() => ({ scrollIntoView }))
    vi.stubGlobal('document', { getElementById })
    const s = await setup({ claim: false, width: 1280 })
    s.click('前往成員頁認領'); await tick()
    expect(getElementById).toHaveBeenCalledWith('desktop-members')
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' })
  })
  it.each([{ configured: false }, { loggedIn: false }, { cloud: false }])('hides the account tab for %o', async options => {
    await setup(options)
    expect(view.text()).not.toContain('我的帳務')
    expect(view.text()).not.toContain('前往成員頁認領')
    expect(view.find('button').filter(button => button.props.class?.includes('h-14'))).toHaveLength(4)
  })
  it.each(['unclaim', 'trip-switch', 'logout', 'local'])('falls back from mine after %s', async change => {
    const s = await setup()
    s.click('我的帳務'); await tick(); expect(view.text()).toContain('我的總付款')
    if (change === 'unclaim') s.sync.myClaimId.value = ''
    if (change === 'trip-switch') s.sync.activeId.value = 'another'
    if (change === 'logout') s.auth.user.value = null
    if (change === 'local') { s.sync.activeId.value = ''; s.sync.status.value = 'home'; await tick(); s.click('改用本機版本') }
    await tick()
    expect(view.text()).toContain(change === 'logout' ? '使用 Google 登入' : 'Members stub')
    expect(view.text()).not.toContain('我的總付款')
    if (change === 'unclaim') {
      s.click('我的帳務'); await tick(); expect(view.text()).toContain('還沒認領分帳成員')
    }
  })
  it('shares the display switch across mobile account and settlement tabs', async () => {
    const s = await setup()
    s.click('我的帳務'); await tick()
    await selectOption(view, '顯示幣別', 'USD'); await tick()
    s.click('結算'); await tick()
    expect(view.find('select')[0].props.value).toBe('USD')
    view.find('select')[0].props.onChange({ target: { value: 'TWD' } }); await tick()
    s.click('我的帳務'); await tick()
    expect(view.text(selectTrigger(view))).toContain('TWD')
  })
  it('adds a full-width desktop account panel and keeps both currency controls in sync', async () => {
    await setup({ width: 1280 })
    expect(view.text()).toContain('我的總付款'); expect(view.text()).toContain('Members stub')
    expect(view.find('select')).toHaveLength(1)
    expect(selectTrigger(view)).toBeTruthy()
    const settlement = view.find('select').find(select => select.props['data-testid'] === 'settlement-currency')
    settlement.props.onChange({ target: { value: 'USD' } }); await tick()
    expect(view.find('select')[0].props.value).toBe('USD')
    expect(view.text(selectTrigger(view))).toContain('USD')
  })
})
