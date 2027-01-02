import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount, selectOption, withRender } from './helpers/vueRenderer'
import { translations } from '../src/config/translation'
import ShareDialog from '../src/components/ShareDialog.vue'
import shareSource from '../src/components/ShareDialog.vue?raw'
import ConfirmDialog from '../src/components/ConfirmDialog.vue'
import confirmSource from '../src/components/ConfirmDialog.vue?raw'
import PeopleDialog from '../src/components/PeopleDialog.vue'
import peopleSource from '../src/components/PeopleDialog.vue?raw'
import EntryPage from '../src/components/EntryPage.vue'
import entrySource from '../src/components/EntryPage.vue?raw'
import JoinDialog from '../src/components/JoinDialog.vue'
import joinSource from '../src/components/JoinDialog.vue?raw'
import AccessScreen from '../src/components/AccessScreen.vue'
import accessSource from '../src/components/AccessScreen.vue?raw'
import InAppBrowserNotice from '../src/components/InAppBrowserNotice.vue'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'
import SyncDialog from '../src/components/SyncDialog.vue'
import syncSource from '../src/components/SyncDialog.vue?raw'
import AccessAdmin from '../src/components/AccessAdmin.vue'
import adminSource from '../src/components/AccessAdmin.vue?raw'
import MenuDialog from '../src/components/MenuDialog.vue'
import menuSource from '../src/components/MenuDialog.vue?raw'
const styleSource = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')

const t = key => translations.zh[key]
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); await nextTick() }
let view
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals(); vi.useRealTimers() })

function mountShare(props) {
  ConfirmDialog.render = withRender(ConfirmDialog, confirmSource).render
  return mount(withRender(ShareDialog, shareSource), { open: true, tripId: 't', name: 'Trip', user: { uid: 'o' }, role: 'owner', t, ...props })
}

describe('redesign dialogs 4/4', () => {
  it('creates and copies in one press when the selected role has no usable link', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const store = { listInvites: vi.fn().mockResolvedValue([]),
      createInvite: vi.fn().mockResolvedValue({ token: 'fresh', role: 'editor', createdBy: 'o', createdAt: '2027', revoked: false }) }
    view = mountShare({ store })
    await tick()
    view.find('button').find(button => view.text(button) === t('createLink')).props.onClick()
    view.find('button').find(button => view.text(button) === t('createLink')).props.onClick()
    await tick()
    expect(store.createInvite).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#join=t.fresh'))
    expect(view.text()).toContain(t('copiedInline'))
  })

  it('keeps a newly created link and asks for manual copy when clipboard fails', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    vi.stubGlobal('document', { activeElement: { focus() {} }, body: { style: {}, append() {} },
      createElement: () => ({ style: {}, select() {}, remove() {} }), execCommand: () => false })
    const store = { listInvites: vi.fn().mockResolvedValue([]),
      createInvite: vi.fn().mockResolvedValue({ token: 'manual', role: 'editor', createdBy: 'o', createdAt: '2027', revoked: false }) }
    view = mountShare({ store })
    await tick()
    view.find('button').find(button => view.text(button) === t('createLink')).props.onClick(); await tick()
    expect(store.createInvite).toHaveBeenCalledTimes(1)
    expect(view.find('p').some(p => p.props.role === 'alert' && p.text === t('copyManual'))).toBe(true)
    expect(view.find('input').some(input => String(input.props.value).includes('#join=t.manual'))).toBe(true)
    expect(view.find('button').some(button => view.text(button) === t('createLink'))).toBe(false)
    view.find('button').find(button => view.text(button) === t('copyLink')).props.onClick(); await tick()
    expect(store.createInvite).toHaveBeenCalledTimes(1)
  })

  it('copies the existing usable link instead of creating another one', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'keep', role: 'editor', createdBy: 'o', createdAt: '2027', revoked: false },
    ]), createInvite: vi.fn() }
    view = mountShare({ store })
    await tick()
    expect(view.find('button').some(button => view.text(button) === t('createLink'))).toBe(false)
    view.find('button').find(button => view.text(button) === t('copyLink')).props.onClick(); await tick()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#join=t.keep'))
    expect(store.createInvite).not.toHaveBeenCalled()
  })

  it('uses action names on dangerous confirmations and keeps MembersPanel default confirm text', async () => {
    ConfirmDialog.render = withRender(ConfirmDialog, confirmSource).render
    view = mount(withRender(ConfirmDialog, confirmSource), { open: true, title: t('deleteTripTitle').replace('{name}', '首爾五日'),
      message: t('deleteTripMessage'), confirmLabel: t('deleteTripAction'), t })
    expect(view.text()).toContain('刪除「首爾五日」？')
    expect(view.find('button').some(button => view.text(button) === t('deleteTripAction'))).toBe(true)
    expect(view.find('button').some(button => view.text(button) === t('confirm'))).toBe(false)
    view.unmount()
    view = mount(withRender(ConfirmDialog, confirmSource), { open: true, title: 'Clear claim', message: 'Sure?', t })
    expect(view.find('button').some(button => view.text(button) === t('confirm'))).toBe(true)
  })

  it('shows the failure reason inside the confirm dialog and ignores repeat confirm while busy', async () => {
    const confirm = vi.fn()
    view = mount(withRender(ConfirmDialog, confirmSource), { open: true, title: 'Delete', message: 'Sure?', error: 'unavailable', busy: true, t, onConfirm: confirm })
    expect(view.text()).toContain(t('accessWriteError'))
    view.find('button').find(button => view.text(button) === t('confirm')).props.onClick()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('traps PeopleDialog focus and restores it after close', async () => {
    const opener = { focus: vi.fn() }
    vi.stubGlobal('document', { activeElement: opener, body: { style: { overflow: 'auto' } } })
    ConfirmDialog.render = withRender(ConfirmDialog, confirmSource).render
    view = mount(withRender(PeopleDialog, peopleSource), { open: true, tripId: 't', role: 'owner', user: { uid: 'o' },
      people: [{ uid: 'o', displayName: 'Owner', role: 'owner' }], store: {}, t })
    const panel = view.find('section')[0]
    panel.focus = vi.fn()
    const first = { focus: vi.fn() }, last = { focus: vi.fn() }
    panel.querySelectorAll = () => [first, last]
    await tick()
    expect(panel.focus).toHaveBeenCalled()
    document.activeElement = last
    const preventDefault = vi.fn()
    panel.props.onKeydown({ key: 'Tab', preventDefault })
    expect(first.focus).toHaveBeenCalled(); expect(preventDefault).toHaveBeenCalled()
    view.unmount(); view = null
    expect(opener.focus).toHaveBeenCalled(); expect(document.body.style.overflow).toBe('auto')
  })

  it('hides a failed manual link unless it is still usable for the selected role', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    vi.stubGlobal('document', { activeElement: { focus() {} }, body: { style: {}, append() {} },
      createElement: () => ({ style: {}, select() {}, remove() {} }), execCommand: () => false })
    const store = { listInvites: vi.fn().mockResolvedValue([]),
      createInvite: vi.fn().mockResolvedValue({ token: 'manual', role: 'editor', createdBy: 'o', createdAt: '2027', revoked: false }),
      revokeInvite: vi.fn().mockResolvedValue() }
    view = mountShare({ store })
    await tick()
    view.find('button').find(button => view.text(button) === t('createLink')).props.onClick(); await tick()
    expect(view.find('input').some(input => String(input.props.value).includes('#join=t.manual'))).toBe(true)
    view.find('button').find(button => button.props.role === 'radio' && view.text(button).includes(t('viewer'))).props.onClick(); await tick()
    expect(view.find('input').some(input => String(input.props.value || '').includes('#join=t.manual'))).toBe(false)
    view.find('button').find(button => button.props.role === 'radio' && view.text(button).includes(t('editor'))).props.onClick(); await tick()
    expect(view.find('input').some(input => String(input.props.value).includes('#join=t.manual'))).toBe(true)
    view.find('button').find(button => view.text(button) === t('revokeLink')).props.onClick(); await tick()
    view.find('button').filter(button => view.text(button) === t('revokeLink')).at(-1).props.onClick(); await tick()
    expect(store.revokeInvite).toHaveBeenCalledOnce()
    expect(view.find('input').some(input => String(input.props.value || '').includes('#join=t.manual'))).toBe(false)
  })

  it('restores confirm focus after busy so Escape still cancels, and ignores a second confirm click', async () => {
    const confirm = vi.fn(), cancel = vi.fn()
    const body = { style: {} }
    vi.stubGlobal('document', { activeElement: body, body })
    view = mount(withRender(ConfirmDialog, confirmSource), { open: true, title: 'Delete', message: 'Sure?', t, onConfirm: confirm, onCancel: cancel })
    const panel = view.find('section')[0]
    panel.focus = vi.fn()
    await tick()
    view.find('button').find(button => view.text(button) === t('confirm')).props.onClick()
    view.find('button').find(button => view.text(button) === t('confirm')).props.onClick()
    expect(confirm).toHaveBeenCalledTimes(1)
    view.state.busy = true
    document.activeElement = body
    await tick()
    expect(panel.focus).toHaveBeenCalled()
    view.state.busy = false
    view.state.error = 'unavailable'
    document.activeElement = body
    panel.focus.mockClear()
    await tick()
    expect(panel.focus).toHaveBeenCalled()
    panel.parent.props.onKeydown({ key: 'Escape', stopPropagation() {} })
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('moves share role focus with arrow keys and restores the share panel after create finishes', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue() } })
    const body = { style: {} }
    vi.stubGlobal('document', { activeElement: body, body })
    let finish
    const store = { listInvites: vi.fn().mockResolvedValue([]),
      createInvite: vi.fn(() => new Promise(resolve => { finish = resolve })) }
    view = mountShare({ store })
    await tick()
    const radios = view.find('button').filter(button => button.props.role === 'radio')
    radios[1].focus = vi.fn()
    view.find('div').find(el => el.props.role === 'radiogroup').props.onKeydown({ key: 'ArrowRight', preventDefault() {} })
    await tick()
    expect(radios[1].props['aria-checked']).toBe(true)
    expect(radios[1].focus).toHaveBeenCalled()
    radios[0].props.onClick(); await tick()
    const panel = view.find('section')[0]
    panel.focus = vi.fn()
    view.find('button').find(button => view.text(button) === t('createLink')).props.onClick()
    await tick()
    document.activeElement = body
    finish({ token: 'fresh', role: 'editor', createdBy: 'o', createdAt: '2027', revoked: false })
    await tick()
    expect(panel.focus).toHaveBeenCalled()
  })

  it('restores PeopleDialog focus after a failed role change', async () => {
    const body = { style: {} }
    vi.stubGlobal('document', { activeElement: body, body })
    ConfirmDialog.render = withRender(ConfirmDialog, confirmSource).render
    view = mount(withRender(PeopleDialog, peopleSource), { open: true, tripId: 't', role: 'owner', user: { uid: 'o' },
      people: [{ uid: 'o', displayName: 'Owner', role: 'owner' }, { uid: 'e', displayName: 'Alexa', role: 'editor' }],
      store: { setRole: vi.fn().mockRejectedValue({ code: 'unavailable' }) }, t })
    const panel = view.find('section')[0]
    panel.focus = vi.fn()
    await tick()
    await selectOption(view, t('changeRole'), t('viewer'))
    document.activeElement = body
    await tick()
    expect(panel.focus).toHaveBeenCalled()
    expect(view.text()).toContain('unavailable')
  })

  it('marks the selected cloud-user tab with aria-selected and matching styles', async () => {
    MenuDialog.render = withRender(MenuDialog, menuSource).render
    view = mount(withRender(AccessAdmin, adminSource), { rows: [], t })
    const tabs = view.find('button').filter(button => button.props.role === 'tab')
    expect(tabs[0].props['aria-selected']).toBe(true)
    expect(tabs[1].props['aria-selected']).toBe(false)
    expect(tabs.every(tab => tab.props['aria-pressed'] === undefined)).toBe(true)
    tabs[1].props.onClick(); await tick()
    expect(tabs[0].props['aria-selected']).toBe(false)
    expect(tabs[1].props['aria-selected']).toBe(true)
    expect(styleSource).toContain('.share-role[aria-selected="true"]')
  })

  it('orders conflict actions as cloud, new trip, then overwrite text, and hides overwrite when forbidden', async () => {
    const choose = vi.fn()
    view = mount(withRender(SyncDialog, syncSource), { plan: { type: 'conflict-prompt', canOverwrite: true }, t, onChoose: choose })
    const labels = view.find('button').map(button => view.text(button))
    expect(labels).toEqual([t('useCloud'), t('uploadAsNew'), t('overwriteCloud')])
    const overwrite = view.find('button').find(button => view.text(button) === t('overwriteCloud'))
    const cloud = view.find('button').find(button => view.text(button) === t('useCloud'))
    const created = view.find('button').find(button => view.text(button) === t('uploadAsNew'))
    expect(cloud.props.class).toContain('btn-primary')
    expect(created.props.class).toContain('btn-secondary')
    expect(overwrite.props.class).toContain('btn-text')
    expect(overwrite.props.class).toContain('text-danger')
    expect(overwrite.props.class).not.toContain('btn-danger')
    expect(overwrite.props.class).not.toContain('btn-primary')
    view.find('button').forEach(button => button.props.onClick())
    expect(choose.mock.calls.map(call => call[0])).toEqual(['cloud', 'new', 'overwrite'])
    view.unmount()
    view = mount(withRender(SyncDialog, syncSource), { plan: { type: 'conflict-prompt', canOverwrite: false }, t })
    expect(view.find('button').map(button => view.text(button))).toEqual([t('useCloud'), t('uploadAsNew')])
    expect(view.find('button').some(button => button.props['aria-label'] === t('close'))).toBe(false)
  })

  it('omits the ticket cut on empty checking, loading and joining cards', async () => {
    JoinDialog.render = withRender(JoinDialog, joinSource).render
    AccessScreen.render = withRender(AccessScreen, accessSource).render
    InAppBrowserNotice.render = withRender(InAppBrowserNotice, noticeSource).render
    const hasCut = () => view.find('div').some(el => String(el.props.class || '').includes('mobile-ticket-cut'))
    view = mount(withRender(EntryPage, entrySource), { mode: 'checking', t })
    expect(view.text()).toContain(t('checkingAuth')); expect(hasCut()).toBe(false)
    view.state.mode = 'loading'; await tick()
    expect(view.text()).toContain(t('cloudLoading')); expect(hasCut()).toBe(false)
    view.unmount()
    view = mount(withRender(JoinDialog, joinSource), { join: { state: 'joining' }, t })
    expect(hasCut()).toBe(false)
    view.unmount()
    view = mount(withRender(EntryPage, entrySource), { mode: 'login', t })
    expect(hasCut()).toBe(true)
  })

  it('shows the admin entry on login and loading, but not on access or invite screens', async () => {
    JoinDialog.render = withRender(JoinDialog, joinSource).render
    AccessScreen.render = withRender(AccessScreen, accessSource).render
    InAppBrowserNotice.render = withRender(InAppBrowserNotice, noticeSource).render
    const onAdmin = vi.fn()
    view = mount(withRender(EntryPage, entrySource), { mode: 'login', isAdmin: true, pendingCount: 2, t, onAdmin })
    expect(view.text()).toContain(t('cloudUsers'))
    expect(view.find('div').some(el => String(el.props.class || '').includes('mobile-ticket-cut'))).toBe(true)
    view.find('button').find(button => view.text(button).startsWith(t('cloudUsers'))).props.onClick()
    expect(onAdmin).toHaveBeenCalledOnce()
    view.state.mode = 'checking'; await tick()
    expect(view.find('button').some(button => view.text(button).startsWith(t('cloudUsers')))).toBe(true)
    expect(view.find('div').some(el => String(el.props.class || '').includes('mobile-ticket-cut'))).toBe(true)
    view.state.mode = 'loading'; await tick()
    expect(view.find('button').some(button => view.text(button).startsWith(t('cloudUsers')))).toBe(true)
    view.state.mode = 'access'; view.state.accessStatus = 'none'; await tick()
    expect(view.text()).not.toContain(t('cloudUsers'))
    view.state.mode = 'login'; view.state.join = { state: 'logged-out', tripName: '東京' }; await tick()
    expect(view.text()).not.toContain(t('cloudUsers'))
  })

  it.each([
    ['login', {}, ['googleSignIn', 'tryLocal']],
    ['home', { banner: 'tripRemoved', error: 'permission-denied' }, ['retrySync', 'newTrip', 'switchToLocal', 'signOut']],
  ])('keeps entry actions for %s', async (mode, extra, keys) => {
    JoinDialog.render = withRender(JoinDialog, joinSource).render
    AccessScreen.render = withRender(AccessScreen, accessSource).render
    InAppBrowserNotice.render = withRender(InAppBrowserNotice, noticeSource).render
    const handlers = { onSignIn: vi.fn(), onLocal: vi.fn(), onNew: vi.fn(), onRetry: vi.fn(), onSignOut: vi.fn() }
    view = mount(withRender(EntryPage, entrySource), { mode, t, ...extra, ...handlers })
    for (const key of keys) view.find('button').find(button => view.text(button) === t(key)).props.onClick()
    if (mode === 'login') { expect(handlers.onSignIn).toHaveBeenCalledOnce(); expect(handlers.onLocal).toHaveBeenCalledOnce() }
    else { expect(handlers.onRetry).toHaveBeenCalledOnce(); expect(handlers.onNew).toHaveBeenCalledOnce(); expect(handlers.onSignOut).toHaveBeenCalledOnce() }
  })
})
