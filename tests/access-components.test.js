import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, h, nextTick, ref } from 'vue'
import { useAccessAdmin } from '../src/composable/useAccessAdmin'
import { ADMIN_EMAIL } from '../src/config/admin'
import { renderToString } from 'vue/server-renderer'
import { mount, withRender } from './helpers/vueRenderer'
import { translations } from '../src/config/translation'
import AccessScreen from '../src/components/AccessScreen.vue'
import screenSource from '../src/components/AccessScreen.vue?raw'
import AccessBanner from '../src/components/AccessBanner.vue'
import bannerSource from '../src/components/AccessBanner.vue?raw'
import AccessAdmin from '../src/components/AccessAdmin.vue'
import adminSource from '../src/components/AccessAdmin.vue?raw'
import EntryPage from '../src/components/EntryPage.vue'
import entrySource from '../src/components/EntryPage.vue?raw'
import MenuDialog from '../src/components/MenuDialog.vue'
import menuSource from '../src/components/MenuDialog.vue?raw'
import ConfirmDialog from '../src/components/ConfirmDialog.vue'
import confirmSource from '../src/components/ConfirmDialog.vue?raw'
import MobileHeader from '../src/components/MobileHeader.vue'
import headerSource from '../src/components/MobileHeader.vue?raw'
const t = key => translations.zh[key]
const Screen = withRender(AccessScreen, screenSource), Banner = withRender(AccessBanner, bannerSource)
AccessScreen.render = Screen.render
MenuDialog.render = withRender(MenuDialog, menuSource).render
ConfirmDialog.render = withRender(ConfirmDialog, confirmSource).render
let view
const tick = () => nextTick()
const click = label => {
  const button = view.find('button').find(row => view.text(row).trim() === label)
  expect(button, label).toBeTruthy(); button.props.onClick()
}
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals() })
it.each(['zh', 'en'])('renders every access screen and banner in %s', async language => {
  const translate = key => translations[language][key]
  for (const status of ['loading', 'none', 'pending', 'approved', 'rejected', 'suspended', 'error']) {
    for (const component of [AccessScreen, AccessBanner]) {
      const html = await renderToString(createSSRApp(component, { status, t: translate, invite: true }))
      expect(html).not.toContain('undefined')
      if (component === AccessScreen) expect(html).toContain(translate('tryLocal'))
    }
  }
})
it('routes access entry ahead of invite login and emits apply, retry, local, sign out', async () => {
  const apply = vi.fn(), local = vi.fn(), signOut = vi.fn(), retry = vi.fn()
  view = mount(withRender(EntryPage, entrySource), { mode: 'access', accessStatus: 'none', join: { state: 'access' }, t,
    onApply: apply, onLocal: local, onSignOut: signOut, onRetryAccess: retry })
  expect(view.text()).toContain(t('joinAfterApproval'))
  click(t('requestAccess')); click(t('tryLocal')); click(t('signOut'))
  expect(apply).toHaveBeenCalledOnce(); expect(local).toHaveBeenCalledOnce(); expect(signOut).toHaveBeenCalledOnce()
  view.state.busy = true; await tick(); expect(view.find('button')[0].props.disabled).toBe(true)
  view.state.accessStatus = 'error'; await tick(); click(t('retrySync')); expect(retry).toHaveBeenCalledOnce()
  for (const status of ['pending', 'rejected', 'suspended']) {
    view.state.accessStatus = status; await tick()
    expect(view.find('button').map(row => view.text(row))).toEqual([t('tryLocal'), t('signOut')])
  }
})
it('keeps banner nonblocking with retryable apply and pending notice', async () => {
  const apply = vi.fn()
  view = mount(Banner, { status: 'none', t, onApply: apply })
  expect(view.text()).toContain(t('accessSoon')); click(t('requestAccess')); expect(apply).toHaveBeenCalledOnce()
  view.state.error = 'unavailable'; await tick(); expect(view.text()).toContain(t('accessWriteError'))
  click(t('requestAccess')); expect(apply).toHaveBeenCalledTimes(2)
  view.state.status = 'pending'; await tick(); expect(view.text()).toContain(t('accessPending')); expect(view.find('button')).toHaveLength(0)
  view.state.status = 'approved'; await tick(); expect(view.find('aside')).toHaveLength(0)
})
it('shows a retry link for a soft read error and emits retry', () => {
  const retry = vi.fn()
  view = mount(Banner, { status: 'error', error: 'unavailable', t, onRetry: retry })
  expect(view.text()).toContain(t('accessError'))
  expect(view.text()).not.toContain(t('accessWriteError'))
  expect(view.find('button')).toHaveLength(1)
  click(t('retrySync')); expect(retry).toHaveBeenCalledOnce()
})
it.each([null, { state: 'access' }])('shows only loading content while access is checked with invite %o', join => {
  view = mount(withRender(EntryPage, entrySource), { mode: 'loading', accessStatus: 'loading', join, t })
  expect(view.text()).toContain(t('cloudLoading'))
  expect(view.text()).not.toContain(t('accessTitle'))
  expect(view.find('button')).toHaveLength(0)
})
it('filters server rows, emits decisions, confirms the named suspension and offers error retry', async () => {
  const decide = vi.fn(), retry = vi.fn(), timestamp = { toDate: () => new Date('2026-12-01T12:00:00Z') }
  const rows = ['pending', 'approved', 'rejected', 'suspended'].map((status, i) => ({ uid: status, status, email: `${i}@example.com`, displayName: `Name ${i}`, requestedAt: timestamp, decidedAt: i ? timestamp : null }))
  view = mount(withRender(AccessAdmin, adminSource), { rows, t, onDecide: decide, onRetry: retry })
  expect(view.text()).toContain('Name 0'); expect(view.text()).not.toContain('Name 1')
  expect(view.text()).toContain(timestamp.toDate().toLocaleString())
  click(t('accessApprove')); expect(decide).toHaveBeenLastCalledWith('pending', 'approved')
  click(t('accessReject')); expect(decide).toHaveBeenLastCalledWith('pending', 'rejected')
  click(t('accessProcessed')); await tick(); expect(view.text()).not.toContain('Name 0'); expect(view.find('li')).toHaveLength(3)
  view.find('input')[0].props.onInput({ target: { value: '1@EXAMPLE' } }); await tick(); expect(view.find('li')).toHaveLength(1)
  click(t('accessSuspend')); await tick(); expect(decide).toHaveBeenCalledTimes(2)
  expect(view.text()).toContain('Name 1 (1@example.com)')
  click(t('cancel')); await tick(); expect(decide).toHaveBeenCalledTimes(2)
  click(t('accessSuspend')); await tick()
  view.find('button').filter(button => view.text(button) === t('accessSuspend')).at(-1).props.onClick(); await tick()
  expect(decide).toHaveBeenLastCalledWith('approved', 'suspended')
  view.find('input')[0].props.onInput({ target: { value: '2@' } }); await tick(); click(t('accessRestore'))
  expect(decide).toHaveBeenLastCalledWith('rejected', 'approved')
  view.find('input')[0].props.onInput({ target: { value: '3@' } }); await tick(); click(t('accessRestore'))
  expect(decide).toHaveBeenLastCalledWith('suspended', 'approved')
  view.state.error = 'unavailable'; await tick(); click(t('retrySync')); expect(retry).toHaveBeenCalledOnce()
  view.state.busy = 'suspended'; await tick(); expect(view.find('button').find(row => view.text(row) === t('accessRestore')).props.disabled).toBe(true)
  view.state.rows = []; await tick(); expect(view.text()).toContain(t('accessEmpty'))
})
it('shows the admin entry and pending badge only to the admin, forwarding the action', async () => {
  const onAdmin = vi.fn()
  view = mount(withRender(MobileHeader, headerSource), { configured: true, user: { uid: 'u' }, trips: [], t, onAdmin, pendingCount: 3 })
  view.find('button').find(row => row.props['aria-label'] === t('settings')).props.onClick(); await tick()
  expect(view.text()).not.toContain(t('cloudUsers'))
  view.state.isAdmin = true; await tick(); expect(view.text()).toContain(t('cloudUsers') + ' 3')
  const button = view.find('button').find(row => view.text(row).startsWith(t('cloudUsers')))
  await button.props.onClick(); expect(onAdmin).toHaveBeenCalledOnce()
})

it.each([
  ['pending', 'approved', 'accessApprove'], ['pending', 'rejected', 'accessReject'],
  ['approved', 'suspended', 'accessSuspend'], ['suspended', 'approved', 'accessRestore'],
  ['rejected', 'approved', 'accessRestore'],
])('updates %s → %s on success without another list snapshot and disables pending actions', async (initial, status, action) => {
  let finish
  const auth = { user: ref({ uid: 'admin', email: ADMIN_EMAIL, emailVerified: true }) }
  const store = { subscribeAccessList: next => {
    next([{ uid: 'u', status: initial, email: 'u@example.com', displayName: 'User' }]); return () => {}
  }, setAccessStatus: vi.fn(() => new Promise(resolve => { finish = resolve })) }
  const admin = useAccessAdmin(auth, { store }), Panel = withRender(AccessAdmin, adminSource)
  try {
    view = mount({ render: () => h(Panel, { rows: admin.rows.value, busy: admin.busy.value, error: admin.error.value, t, onDecide: admin.decide }) })
    if (initial !== 'pending') { click(t('accessProcessed')); await tick() }
    click(t(action)); await tick()
    if (action === 'accessSuspend') { view.find('button').filter(button => view.text(button) === t('accessSuspend')).at(-1).props.onClick(); await tick() }
    expect(store.setAccessStatus).toHaveBeenCalledWith('u', status, auth.user.value)
    expect(admin.rows.value[0].status).toBe(initial)
    expect(view.find('button', view.find('li')[0]).every(button => button.props.disabled)).toBe(true)
    finish(); await Promise.resolve(); await tick()
    expect(admin.rows.value[0].status).toBe(status); expect(admin.busy.value).toBe('')
    if (initial === 'pending') { expect(view.find('li')).toHaveLength(0); click(t('accessProcessed')); await tick() }
    expect(view.text()).toContain(t(`accessStatus_${status}`))
  } finally { admin.stop() }
})

it('keeps an operation error visible inside the confirmation dialog', () => {
  view = mount(withRender(ConfirmDialog, confirmSource), { open: true, error: 'unavailable', t })
  expect(view.text()).toContain(t('accessWriteError'))
  expect(view.find('p').some(paragraph => paragraph.props.role === 'alert')).toBe(true)
})
