import { ref } from 'vue'
import { getFirebase, isFirebaseConfigured } from '../lib/firebase'

const redirectErrors = new Set(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'])
export function useAuth({ configured = isFirebaseConfigured, getClient = getFirebase } = {}) {
  const user = ref(null)
  const status = ref(configured ? 'loading' : 'ready')
  const error = ref('')
  let unsubscribe
  let disposed = false
  async function start() {
    if (!configured) return
    try {
      const { auth, authSdk: f } = await getClient()
      if (disposed) return
      unsubscribe = f.onAuthStateChanged(auth, value => { user.value = value; status.value = 'ready' },
        cause => { error.value = cause.code || cause.message; status.value = 'ready' })
      await f.getRedirectResult(auth)
    } catch (cause) { error.value = cause.code || cause.message; status.value = 'ready' }
  }
  async function signIn() {
    if (!configured) return
    status.value = 'loading'; error.value = ''
    try {
      const { auth, authSdk: f } = await getClient()
      const provider = new f.GoogleAuthProvider()
      try { await f.signInWithPopup(auth, provider) }
      catch (cause) {
        if (!redirectErrors.has(cause.code)) throw cause
        await f.signInWithRedirect(auth, provider)
      }
    } catch (cause) { error.value = cause.code || cause.message }
    finally { status.value = 'ready' }
  }
  async function signOut() {
    if (!configured) return
    error.value = ''
    try { const { auth, authSdk: f } = await getClient(); await f.signOut(auth) }
    catch (cause) { error.value = cause.code || cause.message }
  }
  function stop() { disposed = true; unsubscribe?.() }
  return { configured, user, status, error, start, stop, signIn, signOut }
}
