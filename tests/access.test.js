import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref, watch } from 'vue'
import { useAccess, accessAllowed } from '../src/composable/useAccess'
import { useAccessAdmin } from '../src/composable/useAccessAdmin'
import { ADMIN_EMAIL } from '../src/config/admin'

const user = { uid: 'u', email: 'u@example.com', emailVerified: true }
let access, admin
function setup({ account = user, configured = true, timeoutMs = 8000 } = {}) {
  const listeners = [], auth = { configured, user: ref(account) }
  const store = { subscribeAccess: vi.fn((uid, next, error) => {
    const off = vi.fn(); listeners.push({ uid, next, error, off }); return off
  }), requestAccess: vi.fn().mockResolvedValue() }
  access = useAccess(auth, { store, timeoutMs })
  return { auth, store, listeners, emit: (status, metadata = {}) => listeners.at(-1).next(status ? { status } : null, metadata) }
}
afterEach(() => { access?.stop(); admin?.stop(); access = admin = null; vi.useRealTimers(); vi.unstubAllGlobals() })

describe('access state and soft gate', () => {
  it.each(['none', 'pending', 'approved', 'rejected', 'suspended'])('receives %s and computes cloud identity', status => {
    const s = setup(); expect(access.status.value).toBe('loading'); expect(access.cloudUser.value).toBeNull()
    expect(access.blocked.value).toBe(false)
    s.emit(status === 'none' ? null : status)
    expect(access.status.value).toBe(status)
    expect(!!access.cloudUser.value).toBe(['none', 'pending', 'approved'].includes(status))
  })
  it('allows none/pending/error until denied, clears on approval and blocks rejected/suspended in either stage', () => {
    for (const status of ['none', 'pending', 'error']) {
      expect(accessAllowed(status, false)).toBe(true); expect(accessAllowed(status, true)).toBe(false)
    }
    for (const status of ['rejected', 'suspended', 'loading']) expect(accessAllowed(status, false)).toBe(false)
    expect(accessAllowed('approved', true)).toBe(true)
    expect(accessAllowed('error', true, true)).toBe(true)
    const s = setup(); s.emit(null)
    expect(access.markDenied({ code: 'unavailable' })).toBe(false)
    expect(access.markDenied({ code: 'permission-denied' })).toBe(true)
    expect(access.cloudUser.value).toBeNull(); s.emit('pending'); expect(access.cloudUser.value).toBeNull()
    s.emit('approved'); expect(access.denied.value).toBe(false); expect(access.cloudUser.value.uid).toBe('u')
    expect(access.markDenied({ code: 'permission-denied' })).toBe(false)
    s.emit('suspended'); expect(access.cloudUser.value).toBeNull()
  })
  it('waits for server approval, ignores optimistic writes, times out with retry, accepts cache offline', () => {
    vi.useFakeTimers(); const s = setup()
    s.emit('approved', { fromCache: true }); expect(access.status.value).toBe('loading')
    s.emit('approved', { hasPendingWrites: true }); expect(access.status.value).toBe('loading')
    vi.advanceTimersByTime(8000); expect(access.status.value).toBe('error')
    expect(access.cloudUser.value).toEqual(user); expect(access.blocked.value).toBe(false)
    access.retry(); expect(s.listeners[0].off).toHaveBeenCalledOnce()
    expect(access.status.value).toBe('loading')
    s.emit('approved'); expect(access.status.value).toBe('approved')
    access.retry(); vi.stubGlobal('navigator', { onLine: false }); s.emit('approved', { fromCache: true })
    expect(access.status.value).toBe('approved')
  })
  it('handles listener errors and invalid status with retry', () => {
    const s = setup(); s.listeners[0].error({ code: 'unavailable' })
    expect(access.status.value).toBe('error'); expect(access.error.value).toBe('unavailable')
    access.retry(); s.emit('nonsense'); expect(access.status.value).toBe('error')
    access.retry(); s.emit(null); expect(access.status.value).toBe('none'); expect(access.error.value).toBe('')
  })
  it('keeps read errors soft until a cloud permission denial and hides the gate during retry', () => {
    const s = setup(); s.listeners[0].error({ code: 'permission-denied' })
    expect(access.denied.value).toBe(false)
    expect(access.cloudUser.value).toEqual(user); expect(access.blocked.value).toBe(false)
    expect(access.markDenied({ code: 'permission-denied' })).toBe(true)
    expect(access.cloudUser.value).toBeNull(); expect(access.blocked.value).toBe(true)
    access.retry()
    expect(access.status.value).toBe('loading'); expect(access.blocked.value).toBe(false)
    expect(access.cloudUser.value).toBeNull(); expect(access.denied.value).toBe(true)
    s.listeners.at(-1).error({ code: 'unavailable' })
    expect(access.status.value).toBe('error'); expect(access.blocked.value).toBe(true)
    s.emit('approved'); expect(access.blocked.value).toBe(false); expect(access.denied.value).toBe(false)
  })
  it('treats only the verified admin as approved without a document', async () => {
    const s = setup({ account: { ...user, email: ADMIN_EMAIL } })
    expect(access.isAdmin.value).toBe(true); expect(access.status.value).toBe('approved')
    expect(s.store.subscribeAccess).not.toHaveBeenCalled()
    s.auth.user.value = { ...user, email: ADMIN_EMAIL, emailVerified: false }
    expect(access.isAdmin.value).toBe(false); expect(access.cloudUser.value).toBeNull()
    expect(s.store.subscribeAccess).toHaveBeenCalledOnce()
  })
  it('cleans listeners, state and stale callbacks on sign-out/account switch', async () => {
    const s = setup(); s.emit('pending'); access.markDenied({ code: 'permission-denied' })
    const seen = [], unwatch = watch(access.cloudUser, value => seen.push(value), { flush: 'sync' })
    s.auth.user.value = { ...user, uid: 'switch-while-denied' }
    expect(seen.every(value => value === null)).toBe(true)
    unwatch()
    s.auth.user.value = null
    expect(access.status.value).toBe('none'); expect(access.denied.value).toBe(false)
    expect(s.listeners[0].off).toHaveBeenCalledOnce()
    s.auth.user.value = { ...user, uid: 'other' }
    s.listeners[0].next({ status: 'approved' }, {}); s.listeners[0].error({ code: 'stale' })
    expect(access.status.value).toBe('loading'); expect(access.error.value).toBe('')
    s.emit(null); expect(access.cloudUser.value.uid).toBe('other')
  })
  it('requests only from none, waits for server pending, and supports retry after write failure', async () => {
    const s = setup(); s.emit(null)
    s.store.requestAccess.mockRejectedValueOnce({ code: 'unavailable' })
    await access.request(); expect(access.status.value).toBe('none'); expect(access.error.value).toBe('unavailable')
    await access.request(); expect(access.error.value).toBe(''); expect(s.store.requestAccess).toHaveBeenCalledTimes(2)
    s.emit('pending'); await access.request(); s.emit('rejected'); await access.request(); s.emit('suspended'); await access.request()
    expect(s.store.requestAccess).toHaveBeenCalledTimes(2)
  })
  it('leaves unconfigured local mode alone', () => {
    const s = setup({ configured: false }); expect(s.store.subscribeAccess).not.toHaveBeenCalled()
    expect(access.cloudUser.value).toBeNull()
  })
})

describe('admin server list and retries', () => {
  it('prevents duplicate writes, retains a failed row, and ignores late decisions after account changes', async () => {
    let finish, reject
    const auth = { user: ref({ ...user, email: ADMIN_EMAIL }) }
    const store = { subscribeAccessList: next => { next([{ uid: 'u', status: 'pending' }]); return () => {} },
      setAccessStatus: vi.fn(() => new Promise((yes, no) => { finish = yes; reject = no })) }
    admin = useAccessAdmin(auth, { store })
    const first = admin.decide('u', 'rejected')
    await admin.decide('u', 'approved'); expect(store.setAccessStatus).toHaveBeenCalledOnce()
    reject({ code: 'unavailable' }); await first
    expect(admin.rows.value[0].status).toBe('pending'); expect(admin.busy.value).toBe('')
    expect(admin.error.value).toBe('unavailable')
    const retry = admin.retry(); auth.user.value = null; finish(); await retry
    expect(admin.rows.value).toEqual([]); expect(admin.error.value).toBe('')
  })
  it('subscribes only for admin, uses snapshots for count, retries writes and clears on account change', async () => {
    const auth = { user: ref(user) }, listeners = []
    const store = { subscribeAccessList: vi.fn((next, error) => {
      const off = vi.fn(); listeners.push({ next, error, off }); return off
    }), setAccessStatus: vi.fn().mockRejectedValueOnce({ code: 'unavailable' }).mockResolvedValue() }
    admin = useAccessAdmin(auth, { store }); expect(store.subscribeAccessList).not.toHaveBeenCalled()
    auth.user.value = { ...user, email: ADMIN_EMAIL }
    listeners[0].next([{ uid: 'u', status: 'pending' }]); expect(admin.pendingCount.value).toBe(1)
    await admin.decide('u', 'approved'); expect(admin.error.value).toBe('unavailable')
    await admin.retry(); expect(store.setAccessStatus).toHaveBeenCalledTimes(2); expect(admin.error.value).toBe('')
    expect(admin.rows.value[0].status).toBe('approved'); expect(admin.pendingCount.value).toBe(0)
    listeners[0].next([{ uid: 'u', status: 'approved' }]); expect(admin.pendingCount.value).toBe(0)
    listeners[0].error({ code: 'permission-denied' }); expect(admin.error.value).toBe('permission-denied')
    admin.retry(); expect(listeners[0].off).toHaveBeenCalledOnce()
    auth.user.value = null; expect(admin.rows.value).toEqual([]); expect(listeners[1].off).toHaveBeenCalledOnce()
    listeners[0].next([{ uid: 'stale', status: 'pending' }]); expect(admin.rows.value).toEqual([])
  })
})
