import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import EntryPage from '../src/components/EntryPage.vue'
import pageSource from '../src/components/EntryPage.vue?raw'
import JoinDialog from '../src/components/JoinDialog.vue'
import joinSource from '../src/components/JoinDialog.vue?raw'
import InAppBrowserNotice from '../src/components/InAppBrowserNotice.vue'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'
import { mount, withRender } from './helpers/vueRenderer'
import { translations } from '../src/config/translation'
const t = key => translations.zh[key]
const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); await nextTick() }
let view
const click = label => { const button = view.find('button').find(button => view.text(button) === label); expect(button, label).toBeTruthy(); button.props.onClick() }
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals() })
InAppBrowserNotice.render = withRender(InAppBrowserNotice, noticeSource).render
JoinDialog.render = withRender(JoinDialog, joinSource).render
const Page = withRender(EntryPage, pageSource)
describe('full-page entry screens', () => {
  it.each(['zh', 'en'])('renders translated login, invite and cloud home pages in %s', async language => {
    const translate = key => translations[language][key]
    for (const props of [{ mode: 'login' }, { mode: 'checking' }, { mode: 'home', banner: 'tripRemoved' },
      { mode: 'login', join: { state: 'logged-out', tripName: 'Seoul' } },
      ...['expired', 'invalid', 'denied', 'offline'].map(state => ({ mode: 'login', join: { state } }))]) {
      const html = await renderToString(createSSRApp(EntryPage, { ...props, t: translate }))
      expect(html).toContain('<main'); expect(html).not.toContain('undefined')
      expect(html).not.toContain('<nav'); expect(html).not.toContain('aria-modal')
      if (props.mode === 'login' && !props.join) { expect(html).toContain(translate('googleSignIn')); expect(html).toContain(translate('tryLocal')) }
      if (props.banner) { expect(html).toContain(translate(props.banner)); expect(html).toContain(translate('newTrip')); expect(html).toContain(translate('switchToLocal')) }
    }
  })
  it('offers sign-in and an explicit local choice, while checking shows no actions', async () => {
    const signIn = vi.fn(), local = vi.fn()
    view = mount(Page, { mode: 'checking', t, onSignIn: signIn, onLocal: local })
    expect(view.text()).toContain(t('checkingAuth')); expect(view.find('button')).toHaveLength(0)
    view.state.mode = 'login'; await tick()
    click(t('googleSignIn')); click(t('tryLocal'))
    expect(signIn).toHaveBeenCalledOnce(); expect(local).toHaveBeenCalledOnce()
    view.state.busy = true; await tick()
    expect(view.find('button')[0].props.disabled).toBe(true)
  })
  it('shows invitation login without a close or confirm-join action', async () => {
    const local = vi.fn(), signIn = vi.fn(), retryJoin = vi.fn()
    view = mount(Page, { mode: 'login', join: { state: 'logged-out', tripName: '東京' }, t, onLocal: local, onSignIn: signIn, onRetryJoin: retryJoin })
    expect(view.text()).toContain('登入後加入「東京」')
    expect(view.find('button').map(button => view.text(button))).toEqual([t('googleSignIn'), t('cancelInviteLocal')])
    click(t('googleSignIn')); expect(signIn).toHaveBeenCalledOnce()
    view.state.join = { state: 'joining' }; await tick(); expect(view.find('button')).toHaveLength(0)
    for (const state of ['expired', 'invalid', 'denied', 'offline']) {
      view.state.join = { state }; await tick()
      expect(view.find('button').map(button => view.text(button))).toEqual([t('retrySync'), t('switchToLocal')])
      click(t('retrySync'))
    }
    expect(retryJoin).toHaveBeenCalledTimes(4)
    click(t('switchToLocal')); expect(local).toHaveBeenCalledOnce()
  })
  it('offers cloud-home creation, local choice, sign-out and error retry', () => {
    const newTrip = vi.fn(), local = vi.fn(), signOut = vi.fn(), retry = vi.fn()
    view = mount(Page, { mode: 'home', banner: 'tripRemoved', error: 'permission-denied', t, onNew: newTrip, onLocal: local, onSignOut: signOut, onRetry: retry })
    expect(view.text()).toContain(t('tripRemoved'))
    click(t('newTrip')); click(t('switchToLocal')); click(t('signOut')); click(t('retrySync'))
    for (const action of [newTrip, local, signOut, retry]) expect(action).toHaveBeenCalledOnce()
  })
  it.each(['Line/14', 'Instagram 312', 'FBAN/FBIOS', 'Messenger/400'])('shows browser help and copies the invitation for %s', async userAgent => {
    const writeText = vi.fn().mockResolvedValue(), token = 'a'.repeat(43)
    vi.stubGlobal('navigator', { userAgent, clipboard: { writeText } }); vi.stubGlobal('location', { origin: 'https://host' })
    const signIn = vi.fn()
    view = mount(Page, { mode: 'login', join: { state: 'logged-out', tripId: 't', token }, t, onSignIn: signIn })
    expect(view.text()).toContain(t('inAppBrowserHint')); expect(view.text()).toContain(t('openBrowserHint'))
    click(t('copyLink')); await tick()
    expect(writeText).toHaveBeenCalledWith(`https://host/split-bill/#join=t.${token}`)
    expect(view.text()).toContain(t('copiedInline'))
    click(t('googleSignIn')); expect(signIn).toHaveBeenCalledOnce()
  })
  it('shows the same browser hint for storage errors even in an unrecognized browser', () => {
    vi.stubGlobal('navigator', { userAgent: 'Chrome' })
    view = mount(Page, { mode: 'login', error: 'auth/web-storage-unsupported', t })
    expect(view.text()).toContain(t('inAppBrowserHint')); expect(view.text()).toContain(t('authError'))
  })
})
