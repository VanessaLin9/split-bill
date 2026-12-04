import { afterEach, expect, it, vi } from 'vitest'
import { useCloudSession } from '../src/composable/useCloudSession'
const mock = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), select: vi.fn(), claim: vi.fn(), unclaim: vi.fn() }))
vi.mock('../src/composable/useCloudSync', () => ({ useCloudSync: (...args) => {
  mock.start(...args)
  args[2].state.status.value = 'synced'
  return { stop: mock.stop, selectTrip: mock.select, claimMember: mock.claim, unclaimMember: mock.unclaim }
} }))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })
it('keeps unconfigured startup local and handles an invitation without loading collaboration', async () => {
  const map = new Map(), session = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) }
  vi.stubGlobal('localStorage', session)
  vi.stubGlobal('location', { hash: '#join=t.' + 'a'.repeat(43), pathname: '/split-bill/', search: '' })
  const replaceState = vi.fn(); vi.stubGlobal('history', { replaceState })
  const source = {}, sync = useCloudSession({ configured: false }, source)
  expect(sync.join.value.state).toBe('unconfigured'); expect(replaceState).not.toHaveBeenCalled()
  expect(session.getItem('split-bill:pending-join')).toBeTruthy()
  await sync.selectTrip('t'); expect(mock.start).not.toHaveBeenCalled()
  sync.closeJoin(); expect(sync.join.value).toBeNull(); sync.stop()
})
it('shares reactive state with the lazy sync implementation and forwards actions/cleanup', async () => {
  const source = {}, auth = { configured: true }, onTripDeleted = vi.fn(), sync = useCloudSession(auth, source, { onTripDeleted })
  await sync.selectTrip('t')
  expect(mock.start).toHaveBeenCalledWith(auth, source, expect.objectContaining({ onTripDeleted, state: expect.objectContaining({ status: sync.status, removedTrip: sync.removedTrip }) }))
  expect(sync.status.value).toBe('synced'); expect(mock.select).toHaveBeenCalledWith('t')
  await sync.claimMember('m'); await sync.unclaimMember('u')
  expect(mock.claim).toHaveBeenCalledWith('m'); expect(mock.unclaim).toHaveBeenCalledWith('u')
  sync.stop(); expect(mock.stop).toHaveBeenCalledOnce()
})
it('does not initialize a deferred session after unmount', async () => {
  const sync = useCloudSession({ configured: true }, {})
  sync.stop(); await sync.selectTrip('t')
  expect(mock.start).not.toHaveBeenCalled()
})
