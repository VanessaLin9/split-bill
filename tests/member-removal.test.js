import { afterEach, expect, it, vi } from 'vitest'
import { createRenderer, h, ref, ssrContextKey } from 'vue'

const session = vi.hoisted(() => ({ auth: null, sync: null }))
vi.mock('../src/lib/lazyCloudStore', () => ({ lazyCloudStore: {
  subscribeAccess: (uid, next) => { next({ status: 'approved' }, {}); return () => {} },
  ensureUserDoc: () => Promise.resolve(),
} }))
vi.mock('../src/composable/useAuth', () => ({ useAuth: () => session.auth }))
vi.mock('../src/composable/useCloudSession', () => ({ useCloudSession: () => session.sync }))
vi.mock('../src/lib/fx', async importOriginal => ({ ...await importOriginal(), fetchOfficialRates: vi.fn().mockRejectedValue(new Error('offline')) }))

let unmount
afterEach(() => { unmount?.(); unmount = null; vi.unstubAllGlobals() })

async function setup() {
  const values = new Map()
  vi.stubGlobal('localStorage', { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 390 }))
  vi.stubGlobal('alert', vi.fn())
  vi.resetModules()
  const { useTrip } = await import('../src/composable/useTrip'), source = useTrip(), writer = vi.fn()
  const data = source.getLocalTrip()
  data.trip.members[0].claimedBy = 'other'
  source.setCloudTrip(data, writer)
  session.auth = { user: ref({ uid: 'owner' }), configured: true, status: ref('ready'), error: ref(''), start: vi.fn(), stop: vi.fn() }
  session.sync = { activeId: ref(data.trip.id), role: ref('owner'), people: ref([]), myClaimId: ref(''), banner: ref(''), join: ref(null),
    trips: ref([]), status: ref('synced'), error: ref(''), dialog: ref(null), busy: ref(false),
    unclaimMember: vi.fn().mockResolvedValue(true), stop: vi.fn() }
  const { default: App } = await import('../src/App.vue')
  // Run the actual App setup/lifecycle, with a minimal render to access its removal
  // handler without mounting unrelated panels or requiring a browser DOM.
  const renderer = createRenderer({ createElement: () => ({}), insert() {}, remove() {}, patchProp() {} })
  let remove, toasts
  const app = renderer.createApp({ ...App, render(_ctx, _cache, $props, $setup) { remove = $setup.handleRemoveMember; toasts = $setup.toasts; return h('div') } })
  app.provide(ssrContextKey, {}); app.mount({})
  unmount = () => { app.unmount(); source.endCloudSession() }
  return { source, writer, remove, sync: session.sync, auth: session.auth, member: source.members.value[0], toasts }
}

it.each(['paidBy', 'sharedWith'])('blocks deleting a claimed row referenced by %s before unclaiming', async field => {
  const s = await setup(), other = s.source.members.value[1].id
  s.source.addExpense({ amount: 10, currency: 'TWD', paidBy: field === 'paidBy' ? s.member.id : other,
    sharedWith: field === 'sharedWith' ? [s.member.id] : [other] })
  s.writer.mockClear()
  await s.remove(s.member)
  expect(s.sync.unclaimMember).not.toHaveBeenCalled()
  expect(s.source.members.value.some(member => member.id === s.member.id)).toBe(true)
  expect(s.writer).not.toHaveBeenCalled(); expect(alert).not.toHaveBeenCalled()
  expect(s.toasts.some(toast => toast.key === 'memberInUse')).toBe(true)
})

it.each([true, false])('tries unclaim before deleting an unused row and tolerates result %s', async result => {
  const s = await setup()
  s.sync.unclaimMember.mockImplementation(async uid => {
    expect(uid).toBe('other')
    expect(s.source.members.value.some(member => member.id === s.member.id)).toBe(true)
    return result
  })
  await s.remove(s.member)
  expect(s.sync.unclaimMember).toHaveBeenCalledOnce()
  expect(s.source.members.value.some(member => member.id === s.member.id)).toBe(false)
  expect(s.writer).toHaveBeenCalledOnce()
})

it('does not delete restored local data after logout while unclaim is pending', async () => {
  const s = await setup()
  let resolve
  s.sync.unclaimMember.mockImplementation(() => new Promise(done => { resolve = done }))
  const removing = s.remove(s.member)
  s.source.endCloudSession(); s.auth.user.value = null; s.sync.activeId.value = ''
  resolve(true); await removing
  expect(s.source.members.value.some(member => member.id === s.member.id)).toBe(true)
  expect(s.writer).not.toHaveBeenCalled()
})
