export const uploadDecisionKey = uid => `split-bill:upload-decision:${uid}`
export function readUploadDecision(uid, storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(uploadDecisionKey(uid)) || 'null')
    return ['uploaded', 'skipped', 'later'].includes(value?.choice) ? value : null
  } catch { return null }
}
export function saveUploadDecision(uid, choice, localTripId, storage = globalThis.localStorage) {
  try { storage?.setItem(uploadDecisionKey(uid), JSON.stringify({ choice, localTripId, decidedAt: Date.now() })) } catch { /* optional storage */ }
}
