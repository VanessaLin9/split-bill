import { describe, expect, it, vi } from 'vitest'
import { useAuth } from '../src/composable/useAuth'
import firebaseSource from '../src/lib/firebase.js?raw'
function setup(configured = true) {
  const unsubscribe = vi.fn()
  const client = { auth: {}, authSdk: {
    GoogleAuthProvider: vi.fn(function GoogleAuthProvider() { this.providerId = 'google.com' }),
    signInWithPopup: vi.fn().mockResolvedValue({}), signInWithRedirect: vi.fn().mockResolvedValue({}),
    signOut: vi.fn().mockResolvedValue(), getRedirectResult: vi.fn().mockResolvedValue(null),
    onAuthStateChanged: vi.fn((auth, callback) => { callback({ uid: 'owner' }); return unsubscribe }),
  } }
  const getClient = vi.fn().mockResolvedValue(client)
  return { auth: useAuth({ configured, getClient }), getClient, f: client.authSdk, client, unsubscribe }
}
describe('Google-only auth', () => {
  it('never loads Firebase when unconfigured, even for explicit auth actions', async () => {
    const { auth, getClient } = setup(false)
    await auth.start(); await auth.signIn(); await auth.signOut()
    expect(getClient).not.toHaveBeenCalled()
    expect(auth.user.value).toBeNull()
    // All SDK imports must remain dynamic, not imports in the unconfigured main bundle.
    expect(firebaseSource).not.toMatch(/import\s+.*?from\s+['"]firebase\//)
    expect(firebaseSource).toContain("import('firebase/auth')")
  })
  it('uses GoogleAuthProvider with popup; observes auth state and unsubscribes', async () => {
    const { auth, f, unsubscribe, client } = setup()
    await auth.start(); await auth.signIn()
    expect(auth.user.value.uid).toBe('owner')
    expect(f.GoogleAuthProvider).toHaveBeenCalledOnce()
    expect(f.signInWithPopup).toHaveBeenCalledWith(client.auth, expect.objectContaining({ providerId: 'google.com' }))
    expect(f.signInWithRedirect).not.toHaveBeenCalled()
    auth.stop(); expect(unsubscribe).toHaveBeenCalledOnce()
  })
  it.each(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'])('falls back to Google redirect for %s', async code => {
    const { auth, f, client } = setup()
    f.signInWithPopup.mockRejectedValue({ code })
    await auth.signIn()
    expect(f.signInWithRedirect).toHaveBeenCalledWith(client.auth, f.signInWithPopup.mock.calls[0][1])
    expect(auth.error.value).toBe('')
  })
  it('surfaces popup closure without redirecting and signs out through Firebase', async () => {
    const { auth, f, client } = setup()
    f.signInWithPopup.mockRejectedValue({ code: 'auth/popup-closed-by-user' })
    await auth.signIn()
    expect(auth.error.value).toBe('auth/popup-closed-by-user')
    expect(f.signInWithRedirect).not.toHaveBeenCalled()
    await auth.signOut()
    expect(f.signOut).toHaveBeenCalledWith(client.auth)
  })
})

it.each(['auth/web-storage-unsupported', 'auth/disallowed-useragent'])('surfaces browser restriction %s for the login-page hint', async code => {
  const { auth, f } = setup()
  f.signInWithPopup.mockRejectedValue({ code })
  await auth.signIn()
  expect(auth.error.value).toBe(code); expect(auth.status.value).toBe('ready')
  expect(f.signInWithRedirect).not.toHaveBeenCalled()
})
