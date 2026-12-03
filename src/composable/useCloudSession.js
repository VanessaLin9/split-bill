import { cloudSyncState } from './cloudSyncState'
import { lazyCloudStore } from '../lib/lazyCloudStore'
import { capturePendingInvite, clearPendingInvite } from '../lib/invite'

// Local-mode startup only needs the small unconfigured-invitation notice. Load the
// subscription/migration machinery when cloud features are actually configured.
export function useCloudSession(auth, source, { access, onTripDeleted } = {}) {
  const state = cloudSyncState(auth.user)
  let session, disposed = false
  let pending = capturePendingInvite()
  if (pending || globalThis.location?.hash?.startsWith('#join=')) {
    state.join.value = { ...pending, state: pending ? (auth.configured ? 'logged-out' : 'unconfigured') : 'invalid' }
  }
  function closeJoin() {
    pending = null
    state.join.value = null
    clearPendingInvite()
    if (globalThis.location?.hash?.startsWith('#join=')) globalThis.history?.replaceState(null, '', `${location.pathname}${location.search || ''}`)
  }
  const ready = auth.configured ? import('./useCloudSync').then(({ useCloudSync }) => {
    if (!disposed) session = useCloudSync(auth, source, { state, pending, access, onTripDeleted })
    return session
  }).catch(cause => { if (!disposed) { state.error.value = cause.code || cause.message; state.status.value = 'error' } }) : Promise.resolve()
  const actions = Object.fromEntries(['choose', 'selectTrip', 'newTrip', 'uploadLocal', 'retry', 'confirmJoin',
    'retryJoin', 'leave', 'deleteActiveTrip', 'claimMember', 'unclaimMember', 'goHome'].map(method => [method, (...args) => ready.then(value => value?.[method](...args))]))
  return { ...state, ...actions, store: lazyCloudStore,
    useLocal: (options = {}) => { if (!options.preserveInvite) closeJoin(); return ready.then(value => value?.useLocal(options)) },
    closeJoin: () => session ? session.closeJoin() : closeJoin(),
    stop: () => { disposed = true; session?.stop() },
  }
}
