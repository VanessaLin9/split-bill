import { buildInviteLink } from './invite'

export function detectInAppBrowser(userAgent = globalThis.navigator?.userAgent || '') {
  if (/Line\//i.test(userAgent)) return 'line'
  if (/Instagram/i.test(userAgent)) return 'instagram'
  if (/FBAN|FBAV|FB_IAB|Messenger/i.test(userAgent)) return 'facebook'
  return null
}
export function browserLoginError(code = '') {
  return /web-storage-unsupported|disallowed.?user.?agent|unsupported-browser|operation-not-supported-in-this-environment/i.test(code)
}
export function loginLink(pending, location = globalThis.location, base = import.meta.env.BASE_URL) {
  return pending?.tripId && pending?.token ? buildInviteLink(pending.tripId, pending.token, location, base) : `${location.origin}${base}`
}
export function lineExternalUrl(location) {
  const url = new URL(location.href)
  if (url.searchParams.has('openExternalBrowser')) return null
  url.searchParams.set('openExternalBrowser', '1')
  return url.href
}
// One controller per page load; callers persist the invite before invoking this.
export function createLineRedirect() {
  let attempted = false
  return (location = globalThis.location, userAgent = globalThis.navigator?.userAgent || '') => {
    if (attempted || detectInAppBrowser(userAgent) !== 'line') return null
    attempted = true
    const url = lineExternalUrl(location)
    if (url) { try { location.replace(url) } catch { /* the manual hint stays available */ } }
    return url
  }
}
export async function copyLoginLink(link, { navigator = globalThis.navigator, document = globalThis.document } = {}) {
  try { if (navigator?.clipboard?.writeText) { await navigator.clipboard.writeText(link); return true } } catch { /* use legacy copy */ }
  if (!document?.body) return false
  const field = document.createElement('textarea')
  field.value = link; field.setAttribute('readonly', ''); field.style.position = 'fixed'; field.style.opacity = '0'
  document.body.appendChild(field)
  try { field.select(); return !!document.execCommand('copy') } catch { return false }
  finally { field.remove() }
}
