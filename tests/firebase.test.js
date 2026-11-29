import { afterEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  app: vi.fn(() => ({})), auth: vi.fn(() => ({})), db: vi.fn(() => ({})),
  cache: vi.fn(() => 'persistent'), tabs: vi.fn(() => 'multi-tab'),
}))
vi.mock('firebase/app', () => ({ initializeApp: mocks.app, getApps: () => [] }))
vi.mock('firebase/auth', () => ({ getAuth: mocks.auth }))
vi.mock('firebase/firestore', () => ({ initializeFirestore: mocks.db, persistentLocalCache: mocks.cache, persistentMultipleTabManager: mocks.tabs }))
const required = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID']
function config() { required.forEach(key => vi.stubEnv(`VITE_FIREBASE_${key}`, 'x')) }
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks() })
describe('optional Firebase configuration', () => {
  it.each(required)('does not initialize SDK with missing or blank %s', async missing => {
    for (const value of ['', '   ', undefined]) {
      vi.resetModules(); config(); vi.stubEnv(`VITE_FIREBASE_${missing}`, value)
      const f = await import('../src/lib/firebase')
      expect(f.isFirebaseConfigured).toBe(false)
      expect(await f.getFirebase()).toBeNull()
      expect(mocks.app).not.toHaveBeenCalled()
      expect(mocks.auth).not.toHaveBeenCalled()
      expect(mocks.db).not.toHaveBeenCalled()
    }
  })
  it('initializes lazily once with multi-tab persistent cache and optional values omitted', async () => {
    vi.resetModules(); config()
    vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', '')
    vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', '')
    const f = await import('../src/lib/firebase')
    expect(f.isFirebaseConfigured).toBe(true)
    expect(mocks.app).not.toHaveBeenCalled()
    expect(f.firebaseConfig).not.toHaveProperty('storageBucket')
    const a = await f.getFirebase()
    expect(await f.getFirebase()).toBe(a)
    expect(mocks.app).toHaveBeenCalledTimes(1)
    expect(mocks.tabs).toHaveBeenCalledOnce()
    expect(mocks.cache).toHaveBeenCalledWith({ tabManager: 'multi-tab' })
    expect(mocks.db).toHaveBeenCalledWith(a.app, { localCache: 'persistent' })
  })
})
