import { cloudSyncState } from './cloudSyncState'
import { lazyCloudStore } from '../lib/lazyCloudStore'
import { parseJoinHash } from '../lib/invite'

// Local-mode startup only needs the small unconfigured-invitation notice. Load the
// subscription/migration machinery when cloud features are actually configured.
export function useCloudSession(auth, source) {
  const state = cloudSyncState(auth.user)
  let session, disposed = false
  function closeJoin() {
    state.join.value = null
    try { globalThis.sessionStorage?.removeItem('split-bill:pending-join') } catch { /* optional storage */ }
  }
  if (!auth.configured) {
    let pending
    try { pending = JSON.parse(globalThis.sessionStorage?.getItem('split-bill:pending-join') || 'null') } catch { /* optional storage */ }
    const hash = globalThis.location?.hash
    pending = parseJoinHash(hash) || (pending && parseJoinHash(`#join=${pending.tripId}.${pending.token}`))
    if (pending || hash?.startsWith('#join=')) {
      try { if (pending) globalThis.sessionStorage?.setItem('split-bill:pending-join', JSON.stringify(pending)) } catch { /* optional storage */ }
      state.join.value = { ...pending, state: pending ? 'unconfigured' : 'invalid' }
      globalThis.history?.replaceState(null, '', `${location.pathname}${location.search}`)
    }
  }
  const ready = auth.configured ? import('./useCloudSync').then(({ useCloudSync }) => {
    if (!disposed) session = useCloudSync(auth, source, { state })
    return session
  }).catch(cause => { if (!disposed) { state.error.value = cause.code || cause.message; state.status.value = 'error' } }) : Promise.resolve()
  const actions = Object.fromEntries(['choose', 'selectTrip', 'newTrip', 'uploadLocal', 'retry', 'confirmJoin',
    'retryJoin', 'leave', 'deleteActiveTrip', 'claimMember', 'unclaimMember'].map(method => [method, (...args) => ready.then(value => value?.[method](...args))]))
  return { ...state, ...actions, store: lazyCloudStore,
    closeJoin: () => session ? session.closeJoin() : closeJoin(),
    stop: () => { disposed = true; session?.stop() },
  }
}
