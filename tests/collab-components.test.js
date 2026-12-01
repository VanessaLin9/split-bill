import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Vue from 'vue'
import { createRenderer, createSSRApp, nextTick, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { parse, compileScript } from '@vue/compiler-sfc'
import { compile } from '@vue/compiler-dom'
import ShareDialog from '../src/components/ShareDialog.vue'
import shareSource from '../src/components/ShareDialog.vue?raw'
import JoinDialog from '../src/components/JoinDialog.vue'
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
function withRender(component, source) {
  const { descriptor } = parse(source), bindings = compileScript(descriptor, { id: 'interaction' }).bindings
  const { code } = compile(descriptor.template.content, { mode: 'function', prefixIdentifiers: true, bindingMetadata: bindings })
  return { ...component, render: new Function('Vue', code)(Vue) }
}
const components = [withRender(ShareDialog, shareSource), withRender(JoinDialog, joinSource), withRender(PeopleDialog, peopleSource)]
function mount(component, props) {
  const node = type => ({ type, props: {}, children: [], focus() {} })
  const renderer = createRenderer({
    createElement: node, createText: text => ({ ...node('#text'), text }), createComment: text => ({ ...node('#comment'), text }),
    setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text },
    patchProp: (el, key, old, value) => { el.props[key] = value },
    insert: (el, parent, anchor) => { if (el.parent) el.parent.children = el.parent.children.filter(c => c !== el); el.parent = parent; const i = anchor ? parent.children.indexOf(anchor) : -1; if (i < 0) parent.children.push(el); else parent.children.splice(i, 0, el) },
    remove: el => { if (el?.parent) el.parent.children = el.parent.children.filter(child => child !== el) },
    parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] || null,
  })
  const root = node('root'), state = Vue.reactive({ ...props })
  // Compile the nested confirmation template too; Vitest's SFC output defaults to SSR.
  const confirm = withRender(ConfirmDialog, confirmSource)
  const hostComponent = { ...component, components: { ConfirmDialog: confirm } }
  const app = renderer.createApp({ render: () => Vue.h(hostComponent, state) })
  // script-setup bindings hold imported component objects; attach its render directly for the test host.
  const oldRender = ConfirmDialog.render
  ConfirmDialog.render = confirm.render
  app.provide(ssrContextKey, {}); app.mount(root)
  const find = (type, el = root) => [...(el.type === type ? [el] : []), ...el.children.flatMap(child => find(type, child))]
  const click = label => { const button = find('button').find(el => el.text === label); expect(button, label).toBeTruthy(); button.props.onClick() }
  return { find, click, state, unmount: () => { app.unmount(); ConfirmDialog.render = oldRender } }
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
    expect(view.find('input').map(input => input.props.value.split('.').at(-1))).toEqual(['own-editor', 'own-editor-2', 'own-viewer'])
    expect(view.find('details')).toHaveLength(0)
    view.click(t('regenerateLink')); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'editor', 'Trip', user, ['own-editor', 'own-editor-2'], 7)
    view.click(t('revokeLink')); await tick()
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
    expect(view.find('input')).toHaveLength(2)
    expect(view.find('p').some(p => p.text === 'Created by: Editor Name')).toBe(true)
    const revoke = view.find('button').filter(button => button.text === t('revokeLink'))
    expect(revoke).toHaveLength(2)
    revoke[1].props.onClick(); await tick()
    expect(store.revokeInvite).toHaveBeenCalledWith('t', 'theirs')
    view.unmount()
  })
  it.each(['unconfigured', 'logged-out', 'confirm', 'invalid', 'expired', 'denied', 'offline'])('renders join %s with translations', async state => {
    for (const language of ['zh', 'en']) {
      const html = await render(JoinDialog, { join: { state, tripName: 'Seoul', role: 'viewer' }, t: key => translations[language][key] })
      expect(html).toContain('role="dialog"'); expect(html).toContain('Seoul'); expect(html).not.toContain('undefined')
    }
  })
  it.each(['zh', 'en'])('explains expiry with only a close action in %s', async language => {
    const translate = key => translations[language][key]
    const view = mount(components[1], { join: { state: 'expired' }, t: translate })
    expect(view.find('p').some(p => p.text === translate('joinExpired'))).toBe(true)
    expect(view.find('button').map(button => button.text)).toEqual([translate('close')])
    view.unmount()
  })
  it('defaults to seven days, renders expiry states, and regenerates with the selected expiry', async () => {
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
    expect(view.find('select')[0].props.value).toBe(7)
    expect(view.find('option').map(option => option.text)).toEqual(['1天', '7天', '30天', '不限期'])
    const paragraphs = view.find('p').map(p => p.text)
    expect(paragraphs).toContain('到期：2099/12/08 14:30')
    expect(paragraphs.filter(p => p === '不限期')).toHaveLength(2)
    expect(paragraphs.filter(p => p === '已過期')).toHaveLength(1)
    expect(view.find('button').filter(button => button.text === translate('copyLink'))).toHaveLength(3)
    expect(view.find('button').filter(button => button.text === translate('revokeLink'))).toHaveLength(4)
    expect(view.find('details')).toHaveLength(1)
    view.find('select')[0].props.onChange({ target: { value: '' } }); await tick()
    view.click(translate('regenerateLink')); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'editor', 'Trip', { uid: 'o' }, ['future', 'legacy', 'unlimited'], null)
    view.find('select')[0].props.onChange({ target: { value: '30' } }); await tick()
    view.click(translate('regenerateLink')); await tick()
    expect(store.createInvite.mock.calls.at(-1)[5]).toBe(30)
    view.unmount()
  })
  it('updates a link to expired while the sharing dialog remains open', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const store = { listInvites: vi.fn().mockResolvedValue([
      { token: 'soon', role: 'editor', revoked: false, expiresAt: Date.now() + 1000, expired: false },
    ]) }
    const view = mount(components[0], { open: true, tripId: 't', role: 'owner', user: { uid: 'o' }, store, t })
    await tick()
    expect(view.find('button').filter(button => button.text === t('copyLink'))).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000); await tick()
    expect(view.find('button').filter(button => button.text === t('copyLink'))).toHaveLength(0)
    expect(view.find('p').some(p => p.text === t('inviteExpired'))).toBe(true)
    view.unmount(); expect(vi.getTimerCount()).toBe(0)
  })
  it('emits sign-in, join, close and retry actions from actual buttons', async () => {
    const emitted = [], view = mount(components[1], { join: { state: 'logged-out' }, t,
      onSignIn: () => emitted.push('sign-in'), onJoin: () => emitted.push('join'), onClose: () => emitted.push('close'), onRetry: () => emitted.push('retry') })
    view.click(t('joinSignIn')); view.state.join = { state: 'confirm' }; await tick()
    view.click(t('joinTrip')); view.state.join = { state: 'invalid' }; await tick()
    view.click(t('retrySync')); view.click(t('close'))
    expect(emitted).toEqual(['sign-in', 'join', 'retry', 'close']); view.unmount()
  })
  it('lists existing links, revokes and regenerates editor/viewer links', async () => {
    vi.stubGlobal('location', { origin: 'https://example.com' })
    const writeText = vi.fn().mockResolvedValue()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const old = { token: 'a'.repeat(43), role: 'editor', revoked: false, createdAt: '2026' }
    const store = { listInvites: vi.fn().mockResolvedValue([old]),
      createInvite: vi.fn(async (id, role) => ({ token: role.repeat(10), role, revoked: false, createdAt: '2027' })), revokeInvite: vi.fn().mockResolvedValue() }
    const view = mount(components[0], { open: true, tripId: 't', name: 'Trip', user: { uid: 'o' }, store, t })
    await tick(); expect(view.find('input')[0].props.value).toContain('#join=t.' + old.token)
    view.click(t('copyLink')); await tick()
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('#join=t.' + old.token))
    view.click(t('regenerateLink')); await tick()
    expect(store.createInvite).toHaveBeenCalledWith('t', 'editor', 'Trip', { uid: 'o' }, [old.token], 7)
    view.click(t('revokeLink')); await tick(); expect(store.revokeInvite).toHaveBeenCalled()
    // With no active link, the first creation control belongs to the default editor role.
    view.click(t('createLink')); await tick()
    const buttons = view.find('button').filter(el => el.text === t('createLink'))
    buttons[0].props.onClick(); await tick()
    expect(store.createInvite.mock.calls.at(-1)[1]).toBe('viewer')
    view.unmount()
  })
  it('changes account roles and requires confirmation before removal', async () => {
    const store = { setRole: vi.fn().mockResolvedValue(), removeMember: vi.fn().mockResolvedValue() }
    const view = mount(components[2], { open: true, tripId: 't', role: 'owner', user: { uid: 'o' },
      people: [{ uid: 'o', displayName: 'Owner', role: 'owner' }, { uid: 'e', displayName: 'Editor', role: 'editor' }], store, t })
    await tick(); expect(view.find('select')).toHaveLength(1)
    view.find('select')[0].props.onChange({ target: { value: 'viewer' } }); await tick()
    expect(store.setRole).toHaveBeenCalledWith('t', 'e', 'viewer')
    view.click(t('removeAccount')); await tick(); expect(store.removeMember).not.toHaveBeenCalled()
    view.click(t('confirm')); await tick(); expect(store.removeMember).toHaveBeenCalledWith('t', 'e')
    view.unmount()
  })
  it('offers confirmed leave only to non-owners', async () => {
    const leave = vi.fn(), view = mount(components[2], { open: true, tripId: 't', name: 'Trip', role: 'viewer', user: { uid: 'v' }, people: [], t, onLeave: leave })
    view.click(t('leaveTrip')); await tick(); expect(leave).not.toHaveBeenCalled()
    view.click(t('confirm')); await tick(); expect(leave).toHaveBeenCalledOnce(); view.unmount()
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
    expect(html).toContain('My Account'); expect(html).toContain('my-avatar.png')
    expect(html).toContain('Other Account'); expect(html).toContain('other-avatar.png')
    expect(html).toContain(translate('unclaimMember')); expect(html).toContain(translate('clearClaim'))
    expect(html).not.toContain(translate('claimMember')); expect(html).not.toContain('undefined')
  })
  it.each(['editor', 'viewer'])('lets an unclaimed %s claim, and shows unclaim only for self', async role => {
    const props = { members, people, cloudTrip: true, user: { uid: 'new' }, role, readOnly: role === 'viewer' }
    const html = await render(MembersPanel, props)
    expect(html).toContain(t('claimMember')); expect(html).not.toContain(t('clearClaim')); expect(html).not.toContain(t('unclaimMember'))
    const self = await render(MembersPanel, { ...props, user: { uid: 'me' }, myClaimId: 'a' })
    expect(self).toContain(t('unclaimMember')); expect(self).not.toContain(t('claimMember')); expect(self).not.toContain(t('clearClaim'))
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
    expect(expenseHtml).not.toContain('<button')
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
