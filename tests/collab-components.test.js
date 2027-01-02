import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { mount as mountVue, withRender, selectTrigger, selectOption } from './helpers/vueRenderer'
import { renderToString } from 'vue/server-renderer'
import ShareDialog from '../src/components/ShareDialog.vue'
import shareSource from '../src/components/ShareDialog.vue?raw'
import JoinDialog from '../src/components/JoinDialog.vue'
import InAppBrowserNotice from '../src/components/InAppBrowserNotice.vue'
import noticeSource from '../src/components/InAppBrowserNotice.vue?raw'
import joinSource from '../src/components/JoinDialog.vue?raw'
import PeopleDialog from '../src/components/PeopleDialog.vue'
import peopleSource from '../src/components/PeopleDialog.vue?raw'
import ConfirmDialog from '../src/components/ConfirmDialog.vue'
import confirmSource from '../src/components/ConfirmDialog.vue?raw'
import MembersPanel from '../src/components/MembersPanel.vue'
import membersSource from '../src/components/MembersPanel.vue?raw'
import AddExpensePanel from '../src/components/AddExpensePanel.vue'
import ExpensesPanel from '../src/components/ExpensesPanel.vue'
import OfficialRates from '../src/components/OfficialRates.vue'
import TripSwitcher from '../src/components/TripSwitcher.vue'
import switcherSource from '../src/components/TripSwitcher.vue?raw'
import SyncDialog from '../src/components/SyncDialog.vue'
import { translations } from '../src/config/translation'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const tick = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); await nextTick() }
const t = key => translations.en[key]
const render = (component, props) => renderToString(createSSRApp(component, { t, ...props }))
InAppBrowserNotice.render = withRender(InAppBrowserNotice, noticeSource).render
const components = [withRender(ShareDialog, shareSource), withRender(JoinDialog, joinSource), withRender(PeopleDialog, peopleSource)]
function mount(component, props) {
  ConfirmDialog.render = withRender(ConfirmDialog, confirmSource).render
  const view = mountVue(component, props)
  return { ...view, click: label => {
    const button = view.find('button').find(el => view.text(el) === label || el.props['aria-label'] === label)
    expect(button, label).toBeTruthy(); button.props.onClick()
  } }
}

describe('collaboration dialogs', () => {
  it('shows Share to editors and owners, hides it and the dialog from viewers', async () => {
    for (const role of ['owner', 'editor', 'viewer']) {
      const html = await render(TripSwitcher, { role, activeId: 't', trips: [], status: 'synced' })
      expect(html.includes(t('shareTrip'))).toBe(role !== 'viewer')
    }
    const store = { listInvites: vi.fn().mockResolvedValue([]) }
    const viewer = mount(components[0], { open: true, tripId: 't', role: 'viewer', user: { uid: 'v' }, store, t })
    await tick(); expect(viewer.find('section')).toHaveLength(0); expect(store.listInvites).not.toHaveBeenCalled()
    viewer.unmount()
  })
  it('filters editor links and regenerates/revokes only own links of that role', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const links = [
      { token: 'own-editor', role: 'editor', createdBy: 'e', createdAt: '2026', revoked: false },
      { token: 'own-editor-2', role: 'editor', createdBy: 'e', createdAt: '2025', revoked: false },
      { token: 'own-viewer', role: 'viewer', createdBy: 'e', createdAt: '2026', revoked: false },
      { token: 'other-editor', role: 'editor', createdBy: 'owner', createdAt: '2026', revoked: false },
      { token: 'other-revoked', role: 'viewer', createdBy: 'owner', createdAt: '2026', revoked: true },
    ]
    const user = { uid: 'e' }, store = { listInvites: vi.fn().mockResolvedValue(links),
      createInvite: vi.fn().mockResolvedValue({ token: 'new', role: 'editor', createdBy: 'e', createdAt: '2027', revoked: false }), revokeInvite: vi.fn().mockResolvedValue() }
    const view = mount(components[0], { open: true, tripId: 't', name: 'Trip', user, role: 'editor', store, t })
    await tick()
    expect(store.listInvites).toHaveBeenCalledWith('t', user, 'editor')
    expect(view.find('div').filter(row => String(row.props.class || '').includes('share-link-row'))).toHaveLength(3)
    expect(view.find('button').filter(button => button.text === t('revokeLink'))).toHaveLength(3)
    expect(view.find('details')).toHaveLength(0)
    view.click(t('regenerateLink')); await tick()
    expect(store.createInvite).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('regenerateLink')).at(-1).props.onClick(); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'editor', 'Trip', user, ['own-editor', 'own-editor-2'], null)
    view.click(t('revokeLink')); await tick()
    expect(store.revokeInvite).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('revokeLink')).at(-1).props.onClick(); await tick()
    expect(store.revokeInvite).toHaveBeenCalledWith('t', 'new')
    expect(store.revokeInvite).toHaveBeenCalledTimes(1)
    view.state.role = 'viewer'; await tick()
    expect(view.find('section')).toHaveLength(0)
    view.unmount()
  })
  it('shows all active owner links with creator names and a revoke control for each', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'mine', role: 'editor', createdBy: 'o', createdAt: '2027', revoked: false },
      { token: 'theirs', role: 'editor', createdBy: 'e', createdAt: '2026', revoked: false },
    ]), revokeInvite: vi.fn().mockResolvedValue() }
    const view = mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, role: 'owner', people: [{ uid: 'e', displayName: 'Editor Name' }], store, t })
    await tick()
    expect(view.find('div').filter(row => String(row.props.class || '').includes('share-link-row'))).toHaveLength(2)
    expect(view.find('p').some(p => p.text === 'Created by: Editor Name')).toBe(true)
    const revoke = view.find('button').filter(button => button.text === t('revokeLink'))
    expect(revoke).toHaveLength(2)
    revoke[1].props.onClick(); await tick()
    expect(store.revokeInvite).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('revokeLink')).at(-1).props.onClick(); await tick()
    expect(store.revokeInvite).toHaveBeenCalledWith('t', 'theirs')
    view.unmount()
  })
  it.each(['unconfigured', 'logged-out', 'joining', 'invalid', 'expired', 'denied', 'offline'])('renders join %s with translations', async state => {
    for (const language of ['zh', 'en']) {
      const html = await render(JoinDialog, { join: { state, tripName: 'Seoul', role: 'viewer' }, t: key => translations[language][key] })
      expect(html).toContain('<section'); expect(html).toContain('Seoul'); expect(html).not.toContain('undefined')
    }
  })
  it.each(['zh', 'en'])('explains expiry with retry and an explicit local choice in %s', async language => {
    const translate = key => translations[language][key]
    const view = mount(components[1], { join: { state: 'expired' }, t: translate })
    expect(view.find('p').some(p => p.text === translate('joinExpired'))).toBe(true)
    expect(view.find('button').map(button => button.text)).toEqual([translate('retrySync'), translate('switchToLocal')])
    view.unmount()
  })
  it('infers unlimited expiry, renders expiry states, and regenerates with the selected expiry', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const future = new Date(2099, 11, 8, 14, 30).getTime()
    const store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'future', role: 'editor', revoked: false, expiresAt: future, expired: false },
      { token: 'legacy', role: 'editor', revoked: false },
      { token: 'unlimited', role: 'editor', revoked: false, expiresAt: null, expired: false },
      { token: 'expired', role: 'viewer', revoked: false, expiresAt: 0, expired: true },
      { token: 'revoked', role: 'viewer', revoked: true, expiresAt: 0, expired: true },
    ]), createInvite: vi.fn().mockResolvedValue({ token: 'new', role: 'editor', revoked: false, expiresAt: null }),
    revokeInvite: vi.fn().mockResolvedValue() }
    const translate = key => translations.zh[key]
    const view = mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, role: 'owner', name: 'Trip', store, t: translate })
    await tick()
    expect(view.text(selectTrigger(view))).toContain('不限期')
    selectTrigger(view).props.onClick(); await tick()
    expect(view.find('li').filter(option => option.props.role === 'option').map(option => view.text(option).replace('✓', ''))).toEqual(['1天', '7天', '30天', '不限期'])
    selectTrigger(view).props.onClick(); await tick()
    const paragraphs = view.find('p').map(p => p.text)
    expect(paragraphs).toContain('到期：2099/12/08 14:30')
    expect(paragraphs.filter(p => p === '不限期')).toHaveLength(2)
    expect(paragraphs.filter(p => p === '已過期')).toHaveLength(1)
    expect(view.find('button').filter(button => button.text === translate('copyLink')).length).toBeGreaterThanOrEqual(3)
    expect(view.find('button').filter(button => button.text === translate('revokeLink'))).toHaveLength(4)
    expect(view.find('details')).toHaveLength(1)
    await selectOption(view, translate('inviteExpiry'), '不限期'); await tick()
    view.click(translate('regenerateLink')); await tick()
    expect(store.createInvite).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === translate('regenerateLink')).at(-1).props.onClick(); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'editor', 'Trip', { uid: 'o' }, ['future', 'legacy', 'unlimited'], null)
    await selectOption(view, translate('inviteExpiry'), '30天'); await tick()
    view.click(translate('regenerateLink')); await tick()
    expect(store.createInvite).toHaveBeenCalledTimes(1)
    view.find('button').filter(button => button.text === translate('regenerateLink')).at(-1).props.onClick(); await tick()
    expect(store.createInvite).toHaveBeenCalledTimes(2)
    expect(store.createInvite.mock.calls.at(-1)[5]).toBe(30)
    view.unmount()
  })
  describe('share expiry initialization', () => {
    const invite = (days, overrides = {}) => {
      const createdAt = '2099-12-01T00:00:00Z'
      return { token: 'link', role: 'editor', revoked: false, createdAt,
        expiresAt: days === null ? null : Date.parse(createdAt) + days * 86400000, ...overrides }
    }
    const mountShare = store => {
      vi.stubGlobal('location', { origin: 'https://example.com' })
      return mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, store, t })
    }
    it.each([null, undefined])('keeps unlimited expiry after closing and remounting (expiresAt: %s)', async expiresAt => {
      const store = { listInvites: vi.fn().mockResolvedValue([invite(null, { expiresAt, createdAt: undefined })]) }
      for (let visit = 0; visit < 2; visit++) {
        const close = vi.fn(), view = mountShare(store)
        view.state.onClose = close; await tick()
        expect(view.text(selectTrigger(view))).toBe(t('noExpiry'))
        view.click(t('close')); expect(close).toHaveBeenCalledOnce()
        view.unmount()
      }
      expect(store.listInvites).toHaveBeenCalledTimes(2)
    })
    it.each([1, 7, 30])('infers %s days from the existing link timestamps', async days => {
      const view = mountShare({ listInvites: vi.fn().mockResolvedValue([invite(days)]) })
      await tick()
      expect(view.text(selectTrigger(view))).toBe(days === 1 ? t('expiryDay') : t('expiryDays').replace('{days}', days))
      view.unmount()
    })
    it('uses the newest active link across roles when durations disagree', async () => {
      const view = mountShare({ listInvites: vi.fn().mockResolvedValue([
        invite(1, { token: 'older' }),
        invite(30, { token: 'newest', role: 'viewer', createdAt: '2099-12-02T00:00:00Z', expiresAt: Date.parse('2100-01-01T00:00:00Z') }),
        invite(null, { token: 'revoked', revoked: true, createdAt: '2099-12-03T00:00:00Z' }),
        invite(null, { token: 'expired', expired: true, createdAt: '2099-12-04T00:00:00Z' }),
      ]) })
      await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', 30))
      view.unmount()
    })
    it('ignores other creators\' links for editors', async () => {
      const view = mountShare({ listInvites: vi.fn().mockResolvedValue([
        invite(1, { token: 'own', createdBy: 'o' }),
        invite(null, { token: 'other', createdBy: 'owner', createdAt: '2099-12-02T00:00:00Z' }),
      ]) })
      view.state.role = 'editor'; await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDay'))
      expect(view.find('div').filter(row => String(row.props.class || '').includes('share-link-row'))).toHaveLength(1)
      view.unmount()
    })
    it.each([
      ['missing createdAt', { createdAt: undefined }],
      ['invalid createdAt', { createdAt: 'invalid' }],
      ['unsupported duration', { createdAt: '2099-12-02T00:00:00Z', expiresAt: Date.parse('2099-12-04T00:00:00Z') }],
    ])('skips an unknown duration (%s), or uses seven days when none are known', async (_, overrides) => {
      const unknown = invite(1, { token: 'unknown', ...overrides })
      for (const known of [[], [invite(30, { token: 'known' })]]) {
        const view = mountShare({ listInvites: vi.fn().mockResolvedValue([...known, unknown]) })
        await tick()
        expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', known.length ? 30 : 7))
        view.unmount()
      }
    })
    it.each([
      ['no links', []],
      ['revoked links', [invite(null, { revoked: true })]],
      ['expired links', [invite(1, { createdAt: '2000-01-01T00:00:00Z', expiresAt: Date.parse('2000-01-02T00:00:00Z') })]],
    ])('defaults to seven days with %s', async (_, rows) => {
      const view = mountShare({ listInvites: vi.fn().mockResolvedValue(rows) })
      await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', 7))
      view.unmount()
    })
    it.each([1, 7, 30, null])('preserves a user choice made before loading finishes (%s)', async days => {
      let resolve
      const store = { listInvites: vi.fn(() => new Promise(done => { resolve = done })) }
      const view = mountShare(store)
      const label = days === null ? t('noExpiry') : days === 1 ? t('expiryDay') : t('expiryDays').replace('{days}', days)
      expect(selectTrigger(view).props.disabled).toBe(false)
      await selectOption(view, t('inviteExpiry'), label)
      resolve([invite(days === null ? 1 : null)]); await tick()
      expect(view.text(selectTrigger(view))).toBe(label)
      view.unmount()
    })
    it('reinitializes on trip changes until the user makes a choice', async () => {
      const store = { listInvites: vi.fn().mockResolvedValueOnce([invite(null)])
        .mockResolvedValueOnce([invite(1)]).mockResolvedValueOnce([]).mockResolvedValueOnce([invite(null)]) }
      const view = mountShare(store)
      await tick(); expect(view.text(selectTrigger(view))).toBe(t('noExpiry'))
      view.state.tripId = 'second'; await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDay'))
      view.state.tripId = 'empty'; await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', 7))
      await selectOption(view, t('inviteExpiry'), t('expiryDays').replace('{days}', 30))
      view.state.tripId = 'third'; await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', 30))
      view.unmount()
    })
    it('ignores a stale trip load after switching trips', async () => {
      let resolveFirst
      const store = { listInvites: vi.fn().mockImplementationOnce(() => new Promise(done => { resolveFirst = done }))
        .mockResolvedValueOnce([invite(30)]) }
      const view = mountShare(store)
      view.state.tripId = 'second'; await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', 30))
      resolveFirst([invite(null)]); await tick()
      expect(view.text(selectTrigger(view))).toBe(t('expiryDays').replace('{days}', 30))
      view.unmount()
    })
  })
  it('updates a link to expired while the sharing dialog remains open', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'soon', role: 'editor', revoked: false, expiresAt: Date.now() + 1000, expired: false },
    ]) }
    const view = mount(components[0], { open: true, tripId: 't', role: 'owner', user: { uid: 'o' }, store, t })
    await tick()
    expect(view.find('button').filter(button => button.text === t('copyLink')).length).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(1000); await tick()
    expect(view.find('button').filter(button => button.text === t('copyLink'))).toHaveLength(0)
    expect(view.find('p').some(p => p.text === t('inviteExpired'))).toBe(true)
    view.unmount(); expect(vi.getTimerCount()).toBe(0)
  })
  it('emits sign-in, explicit cancellation and retry actions without a join confirmation from actual buttons', async () => {
    const emitted = [], view = mount(components[1], { join: { state: 'logged-out' }, t,
      onSignIn: () => emitted.push('sign-in'), onJoin: () => emitted.push('join'), onClose: () => emitted.push('close'), onRetry: () => emitted.push('retry') })
    view.click(t('googleSignIn')); view.state.join = { state: 'joining' }; await tick()
    expect(view.find('button')).toHaveLength(0)
    view.state.join = { state: 'invalid' }; await tick()
    view.click(t('retrySync')); view.click(t('switchToLocal'))
    expect(emitted).toEqual(['sign-in', 'retry', 'close']); view.unmount()
  })
  it('lists existing links, revokes and regenerates editor/viewer links', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const old = { token: 'a'.repeat(43), role: 'editor', revoked: false, createdAt: '2026' }
    const store = { listInvites: vi.fn().mockResolvedValue([old]),
      createInvite: vi.fn(async (id, role) => ({ token: role.repeat(10), role, revoked: false, createdAt: '2027' })), revokeInvite: vi.fn().mockResolvedValue() }
    const view = mount(components[0], { open: true, tripId: 't', name: 'Trip', user: { uid: 'o' }, store, t })
    await tick(); expect(view.find('div').filter(row => String(row.props.class || '').includes('share-link-row'))).toHaveLength(1)
    view.click(t('copyLink')); await tick()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#join=t.' + old.token))
    expect(store.createInvite).not.toHaveBeenCalled()
    view.click(t('regenerateLink')); await tick()
    expect(store.createInvite).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('regenerateLink')).at(-1).props.onClick(); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'editor', 'Trip', { uid: 'o' }, [old.token], null)
    view.click(t('revokeLink')); await tick(); expect(store.revokeInvite).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('revokeLink')).at(-1).props.onClick(); await tick(); expect(store.revokeInvite).toHaveBeenCalled()
    view.click(t('createLink')); await tick()
    view.find('button').find(button => button.props.role === 'radio' && view.text(button).includes(t('viewer'))).props.onClick(); await tick()
    view.click(t('createLink')); await tick()
    expect(store.createInvite.mock.calls.at(-1)[1]).toBe('viewer')
    view.unmount()
  })
  it.each(['zh', 'en'])('shows distinct role cards with hints and primary creation buttons in %s', async language => {
    const translate = key => translations[language][key]
    const store = { listInvites: vi.fn().mockResolvedValue([]),
      createInvite: vi.fn(async (id, role) => ({ token: role, role, revoked: false })) }
    vi.stubGlobal('location', { origin: 'https://example.com' })
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue() } })
    const user = { uid: 'o' }
    const view = mount(components[0], { open: true, tripId: 't', name: 'Trip', user, store, t: translate })
    // Creation stays disabled while the initial invite list is loading.
    expect(view.find('button').filter(button => button.text === translate('createLink')).every(button => button.props.disabled)).toBe(true)
    await tick()
    const expiryLabel = language === 'zh' ? '新連結／重新產生效期' : 'Expiry for new / regenerated links'
    expect(translate('inviteExpiry')).toBe(expiryLabel)
    expect(selectTrigger(view).props['aria-label']).toBe(expiryLabel)
    expect(view.text(view.find('label')[0])).toContain(expiryLabel)
    const radios = view.find('button').filter(button => button.props.role === 'radio')
    expect(radios).toHaveLength(2)
    expect(radios[0].props['aria-checked']).toBe(true)
    expect(view.text(radios[0])).toContain(translate('editor'))
    expect(view.text(radios[0])).toContain(translate('editorRoleHint'))
    expect(view.text(radios[1])).toContain(translate('viewerRoleHint'))
    const buttons = view.find('button').filter(button => button.text === translate('createLink'))
    expect(buttons).toHaveLength(1)
    expect(buttons[0].props.class).toContain('btn-primary')
    radios[1].props.onClick(); await tick()
    view.click(translate('createLink')); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'viewer', 'Trip', user, [], 7)
    view.unmount()
  })
  it.each(['zh', 'en'])('shows copied feedback only in the button for two seconds in %s', async language => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const writeText = vi.fn().mockResolvedValue(), translate = key => translations[language][key]
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'copy-me', role: 'editor', revoked: false, expiresAt: Date.now() + 60000 },
    ]) }
    const view = mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, store, t: translate })
    await tick()
    view.click(translate('copyLink')); await tick()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#join=t.copy-me'))
    const copied = view.find('button').find(button => button.text === translate('copiedInline'))
    expect(copied).toBeTruthy(); expect(copied.props.class).toContain('w-full'); expect(copied.props.class).toContain('btn-primary')
    expect(view.find('p').some(p => [translate('copiedInline'), translate('copied')].includes(p.text))).toBe(false)
    expect(view.find('p').filter(p => p.props.role === 'status')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1999); await tick()
    expect(copied.text).toBe(translate('copiedInline'))
    await vi.advanceTimersByTimeAsync(1); await tick()
    expect(copied.text).toBe(translate('copyLink'))
    // A second successful copy starts a fresh timeout; unmount clears both timers.
    view.click(translate('copyLink')); await tick()
    view.unmount(); expect(vi.getTimerCount()).toBe(0)
  })
  it.each([true, false])('keeps the clipboard fallback and manual-copy error (execCommand succeeds: %s)', async succeeds => {
    vi.useFakeTimers()
    vi.stubGlobal('location', { origin: 'https://example.com' })
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('unavailable')) } })
    const input = { style: {}, select: vi.fn(), remove: vi.fn() }, copyButton = { focus: vi.fn() }
    const execCommand = vi.fn().mockReturnValue(succeeds)
    vi.stubGlobal('document', { activeElement: copyButton, body: { style: {}, append: vi.fn() },
      createElement: vi.fn().mockReturnValue(input), execCommand })
    const store = { listInvites: vi.fn().mockResolvedValue([{ token: 'fallback', role: 'editor', revoked: false }]) }
    const view = mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, store, t })
    await tick(); view.click(t('copyLink')); await tick()
    expect(input.value).toContain('#join=t.fallback')
    expect(input.select).toHaveBeenCalledOnce(); expect(execCommand).toHaveBeenCalledWith('copy')
    expect(input.remove).toHaveBeenCalledOnce(); expect(copyButton.focus).toHaveBeenCalledOnce()
    expect(view.find('button').some(button => button.text === t('copiedInline'))).toBe(succeeds)
    expect(view.find('p').some(p => p.props.role === 'alert' && p.text === t('copyManual'))).toBe(!succeeds)
    view.unmount(); expect(vi.getTimerCount()).toBe(0)
  })
  it.each(['revokeLink', 'regenerateLink'])('cancels %s via Cancel, Escape or confirmation backdrop without changing invites', async action => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const close = vi.fn(), store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'keep-me', role: 'editor', revoked: false },
    ]), revokeInvite: vi.fn(), createInvite: vi.fn() }
    const view = mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, store, t, onClose: close })
    await tick()
    expect(view.find('p').some(p => p.text === t('revokeLinkHint'))).toBe(true)
    for (const dismiss of ['cancel', 'escape', 'backdrop']) {
      view.click(t(action)); await tick()
      expect(view.find('section')).toHaveLength(2)
      expect(view.find('p').some(p => p.text === t(action + 'Confirm'))).toBe(true)
      if (dismiss === 'cancel') view.click(t('cancel'))
      else {
        const overlay = view.find('section')[1].parent, wrapper = overlay.parent
        if (dismiss === 'escape') {
          const event = { key: 'Escape', stopPropagation: vi.fn() }
          overlay.props.onKeydown(event)
          wrapper.props.onKeydown(event)
          expect(event.stopPropagation).toHaveBeenCalled()
        } else {
          wrapper.firstElementChild = overlay
          wrapper.props.onClick({ target: overlay, currentTarget: wrapper })
        }
      }
      await tick()
      expect(view.find('section')).toHaveLength(1)
      expect(store.revokeInvite).not.toHaveBeenCalled(); expect(store.createInvite).not.toHaveBeenCalled()
      expect(close).not.toHaveBeenCalled()
    }
    view.unmount()
  })
  it('locks scroll, traps share and confirmation focus, closes from header/backdrop/Escape and restores focus', async () => {
    const opener = { focus: vi.fn() }, first = { focus: vi.fn() }, last = { focus: vi.fn() }
    vi.stubGlobal('document', { activeElement: opener, body: { style: { overflow: 'auto' } } })
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const close = vi.fn(), store = { listInvites: vi.fn().mockResolvedValue([{ token: 'link', role: 'editor', revoked: false }]) }
    const view = mount(components[0], { open: true, tripId: 't', user: { uid: 'o' }, store, t, onClose: close })
    const panel = view.find('section')[0]
    panel.focus = vi.fn(); panel.querySelectorAll = () => [first, last]
    await tick()
    expect(panel.focus).toHaveBeenCalled(); expect(document.body.style.overflow).toBe('hidden')
    expect(panel.props.class).toContain('overflow-hidden')
    expect(view.find('div').some(el => String(el.props.class || '').includes('dialog-scroll'))).toBe(true)
    const forward = { key: 'Tab', preventDefault: vi.fn() }
    document.activeElement = last; panel.props.onKeydown(forward)
    expect(forward.preventDefault).toHaveBeenCalledOnce(); expect(first.focus).toHaveBeenCalledOnce()
    const backward = { key: 'Tab', shiftKey: true, preventDefault: vi.fn() }
    document.activeElement = first; panel.props.onKeydown(backward)
    expect(backward.preventDefault).toHaveBeenCalledOnce(); expect(last.focus).toHaveBeenCalledOnce()
    const actionButton = view.find('button').find(button => button.text === t('revokeLink'))
    actionButton.focus = vi.fn(); document.activeElement = actionButton
    view.click(t('revokeLink')); await nextTick()
    const confirmation = view.find('section')[1].parent.parent
    const cancel = view.find('button').find(button => button.text === t('cancel'))
    const confirm = view.find('button').find(button => button.text === t('revokeLink') && button.props.class.includes('btn-danger'))
    cancel.focus = vi.fn(); confirm.focus = vi.fn()
    confirmation.querySelector = () => cancel
    confirmation.querySelectorAll = () => [cancel, confirm]
    await tick(); expect(cancel.focus).toHaveBeenCalledOnce()
    document.activeElement = confirm
    confirmation.props.onKeydown({ key: 'Tab', preventDefault() {} })
    expect(cancel.focus).toHaveBeenCalledTimes(2)
    view.click(t('cancel')); await tick(); expect(actionButton.focus).toHaveBeenCalled()
    view.click(t('close')); expect(close).toHaveBeenCalledOnce()
    const backdrop = view.find('div')[0]
    backdrop.props.onClick({ target: panel, currentTarget: backdrop }); expect(close).toHaveBeenCalledOnce()
    backdrop.props.onClick({ target: backdrop, currentTarget: backdrop }); expect(close).toHaveBeenCalledTimes(2)
    backdrop.props.onKeydown({ key: 'Escape', stopPropagation() {} }); expect(close).toHaveBeenCalledTimes(3)
    view.state.open = false; await tick()
    expect(document.body.style.overflow).toBe('auto'); expect(opener.focus).toHaveBeenCalledOnce()
    view.state.open = true; document.activeElement = opener; await tick()
    view.unmount()
    expect(document.body.style.overflow).toBe('auto'); expect(opener.focus).toHaveBeenCalledTimes(2)
  })
  it('explains multi-use invites and member removal in both locales, with matching new keys', () => {
    expect(translations.zh.inviteNotice).toBe('持有連結且已核准雲端使用權的登入者才能加入。大家都加入後可撤銷連結，已加入的成員不受影響；要移出某人請到成員頁移除。')
    expect(translations.en.inviteNotice).toBe('Signed-in users with approved cloud access can join with this link. After everyone has joined you can revoke the link; people who already joined stay. To remove someone, use the members page.')
    expect(translations.zh.inviteNotice).not.toContain('移除成員後，也請撤銷')
    expect(translations.en.inviteNotice).not.toContain('Revoke it after removing someone')
    for (const key of ['editorRoleHint', 'viewerRoleHint', 'revokeLinkHint', 'revokeLinkConfirm', 'regenerateLinkConfirm', 'copiedInline']) {
      expect(translations.zh[key]).toBeTruthy(); expect(translations.en[key]).toBeTruthy()
    }
    expect(translations.zh.copiedInline).toBe('✓ 已複製'); expect(translations.en.copiedInline).toBe('✓ Copied')
  })
  it('changes account roles and requires confirmation before removal', async () => {
    const store = { setRole: vi.fn().mockResolvedValue(), removeMember: vi.fn().mockResolvedValue() }
    const view = mount(components[2], { open: true, tripId: 't', role: 'owner', user: { uid: 'o' },
      people: [{ uid: 'o', displayName: 'Owner', role: 'owner' }, { uid: 'e', displayName: 'Editor', role: 'editor' }], store, t })
    await tick(); expect(view.find('button').filter(el => el.props['aria-haspopup'] === 'listbox')).toHaveLength(1)
    await selectOption(view, t('changeRole'), t('viewer')); await tick()
    expect(store.setRole).toHaveBeenCalledWith('t', 'e', 'viewer')
    view.click(t('removeAccount')); await tick(); expect(store.removeMember).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('removeAccount')).at(-1).props.onClick(); await tick(); expect(store.removeMember).toHaveBeenCalledWith('t', 'e')
    view.unmount()
  })
  it('closes only the nested confirm on Escape and ignores close while busy', async () => {
    const onClose = vi.fn(), store = { setRole: vi.fn().mockResolvedValue(), removeMember: vi.fn().mockResolvedValue() }
    const view = mount(components[2], { open: true, tripId: 't', role: 'owner', user: { uid: 'o' },
      people: [{ uid: 'o', displayName: 'Owner', role: 'owner' }, { uid: 'e', displayName: 'Editor', role: 'editor' }], store, t, onClose })
    await tick(); view.click(t('removeAccount')); await tick()
    const confirm = view.find('div').find(el => String(el.props.class || '').includes('z-[70]'))
    const stop = vi.fn()
    confirm.props.onKeydown({ key: 'Escape', stopPropagation: stop }); await tick()
    expect(stop).toHaveBeenCalledOnce(); expect(onClose).not.toHaveBeenCalled()
    expect(view.text()).toContain(t('accountMembers'))
    expect(view.find('div').some(el => String(el.props.class || '').includes('z-[70]'))).toBe(false)
    view.unmount()
    const cancel = vi.fn()
    const busyView = mount(withRender(ConfirmDialog, confirmSource), { open: true, title: 'Delete', message: 'Sure?', busy: true, t, onCancel: cancel })
    const close = busyView.find('button').find(el => el.props['aria-label'] === t('close'))
    expect(close.props.disabled).toBe(true)
    busyView.find('div')[0].props.onKeydown({ key: 'Escape', stopPropagation() {} })
    expect(cancel).not.toHaveBeenCalled()
    busyView.unmount()
  })
  it('offers confirmed leave only to non-owners', async () => {
    const leave = vi.fn(), view = mount(components[2], { open: true, tripId: 't', name: 'Trip', role: 'viewer', user: { uid: 'v' }, people: [], t, onLeave: leave })
    view.click(t('leaveTrip')); await tick(); expect(leave).not.toHaveBeenCalled()
    view.find('button').filter(button => button.text === t('leaveTrip')).at(-1).props.onClick(); await tick(); expect(leave).toHaveBeenCalledOnce(); view.unmount()
  })
  it('only offers use-cloud/upload-as-new for foreign same-id conflicts', async () => {
    const html = await render(SyncDialog, { plan: { type: 'conflict-prompt', canOverwrite: false } })
    expect(html).not.toContain(t('overwriteCloud')); expect(html).toContain(t('useCloud')); expect(html).toContain(t('uploadAsNew'))
  })
})

describe('split member claims', () => {
  const members = [{ id: 'a', name: 'Alice', claimedBy: 'me' }, { id: 'b', name: 'Bob', claimedBy: 'other' }, { id: 'c', name: 'Chris' }]
  const people = [{ uid: 'me', displayName: 'My Account', photoURL: 'my-avatar.png' }, { uid: 'other', displayName: 'Other Account', photoURL: 'other-avatar.png' }]
  it.each(['zh', 'en'])('shows linked names/avatars and own/owner actions in %s', async language => {
    const translate = key => translations[language][key]
    const html = await render(MembersPanel, { members, people, user: { uid: 'me' }, cloudTrip: true, role: 'owner', myClaimId: 'a', t: translate })
    expect(html).toContain(translate('claimedYou'))
    expect(html).toContain('Other Account'); expect(html).toContain('other-avatar.png')
    expect(html).toContain(translate('unclaimMember')); expect(html).toContain(translate('clearClaim'))
    expect(html).not.toContain(`>${translate('claimMember')}</button>`); expect(html).not.toContain('undefined')
  })
  it.each(['editor', 'viewer'])('lets an unclaimed %s claim, and shows unclaim only for self', async role => {
    const props = { members, people, cloudTrip: true, user: { uid: 'new' }, role, readOnly: role === 'viewer' }
    const html = await render(MembersPanel, props)
    expect(html).toContain(t('claimMember')); expect(html).not.toContain(t('clearClaim')); expect(html).not.toContain(t('unclaimMember'))
    const self = await render(MembersPanel, { ...props, user: { uid: 'me' }, myClaimId: 'a' })
    expect(self).toContain(t('unclaimMember')); expect(self).not.toContain(`>${t('claimMember')}</button>`); expect(self).not.toContain(t('clearClaim'))
  })
  it('emits claim/unclaim for a viewer and confirms owner clear before emitting', async () => {
    const claim = vi.fn(), unclaim = vi.fn()
    const view = mount(withRender(MembersPanel, membersSource), { members, people, cloudTrip: true, role: 'viewer', readOnly: true, user: { uid: 'new' }, t, onClaim: claim, onUnclaim: unclaim })
    view.click(t('claimMember')); expect(claim).toHaveBeenCalledWith('c')
    view.state.user = { uid: 'me' }; view.state.myClaimId = 'a'; await tick()
    view.click(t('unclaimMember')); expect(unclaim).toHaveBeenCalledWith('me')
    unclaim.mockClear(); view.state.role = 'owner'; await tick()
    view.click(t('clearClaim')); await tick(); expect(unclaim).not.toHaveBeenCalled()
    view.click(t('cancel')); await tick(); expect(unclaim).not.toHaveBeenCalled()
    view.click(t('clearClaim')); await tick(); view.click(t('confirm')); await tick()
    expect(unclaim).toHaveBeenCalledWith('other'); view.unmount()
  })
  it('keeps local mode free of claim UI, including saved cloud-looking member fields', async () => {
    const html = await render(MembersPanel, { members, people, role: 'owner', user: { uid: 'me' } })
    expect(html).not.toContain('Account'); expect(html).not.toContain('avatar')
    expect(html).not.toContain(t('claimMember')); expect(html).not.toContain(t('clearClaim')); expect(html).not.toContain(t('unclaimMember'))
  })
})

describe('viewer controls', () => {
  const trip = { baseCurrency: 'TWD', fxRates: {} }
  it('hides split-member and expense removal; disables adding and rate refresh', async () => {
    const memberHtml = await render(MembersPanel, { readOnly: true, members: [{ id: 'a', name: 'A' }], newMember: '' })
    expect(memberHtml).not.toContain('<button'); expect(memberHtml).not.toContain('<input')
    const expenseHtml = await render(ExpensesPanel, { readOnly: true, expenses: [{ id: 'e', amount: 10, currency: 'TWD', paidBy: 'a', sharedWith: ['a'] }], memberNames: { a: 'A' }, trip })
    expect(expenseHtml).not.toContain(t('editExpense')); expect(expenseHtml).not.toContain(t('removeExpense'))
    expect(expenseHtml).not.toContain(t('editShort')); expect(expenseHtml).not.toContain(t('deleteShort'))
    const addHtml = await render(AddExpensePanel, { readOnly: true, members: [], sharedWith: [], currency: 'TWD', trip })
    expect(addHtml).toContain('<fieldset disabled')
    const ratesHtml = await render(OfficialRates, { readOnly: true, trip })
    expect(ratesHtml).toMatch(/<button[^>]* disabled/)
  })
  it('keeps a partially typed trip name across snapshot/status updates', async () => {
    const rename = vi.fn(), view = mount(withRender(TripSwitcher, switcherSource), {
      activeId: 't', trips: [], role: 'owner', name: 'Original', status: 'synced', t, onRename: rename,
    })
    let input = view.find('input')[0]
    input.props.onFocus(); input.props.onInput({ target: { value: 'Typing draft' } }); await tick()
    view.state.status = 'syncing'; view.state.name = 'Remote name'; await tick()
    input = view.find('input')[0]; expect(input.props.value).toBe('Typing draft')
    input.props.onChange(); expect(rename).toHaveBeenCalledWith('Typing draft')
    view.unmount()
  })
  it('shows the role badge, disables rename, and hides owner controls', async () => {
    const html = await render(TripSwitcher, { role: 'viewer', activeId: 't', trips: [], name: 'Trip', status: 'synced' })
    expect(html).toContain(t('viewer')); expect(html).toMatch(/<input[^>]* disabled/)
    expect(html).not.toContain(t('shareTrip')); expect(html).not.toContain(t('deleteTrip'))
    expect(html).toContain(t('accountMembers'))
  })
})
