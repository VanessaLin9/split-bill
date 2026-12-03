import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useEntryMode } from '../src/lib/entryMode'
let entry
const setup = (configured = true, status = 'loading', user = null) => {
  const auth = { configured, user: ref(user), status: ref(status) }
  entry = useEntryMode(auth)
  return auth
}
afterEach(() => { entry?.stop(); vi.useRealTimers() })
describe('entry mode', () => {
  it('waits for auth before selecting cloud or login', () => {
    const auth = setup()
    expect(entry.mode.value).toBe('checking')
    auth.user.value = { uid: 'u' }; expect(entry.mode.value).toBe('cloud')
    auth.status.value = 'ready'; expect(entry.mode.value).toBe('cloud')
    auth.user.value = null; expect(entry.mode.value).toBe('login')
  })
  it('always starts signed-out users on login; local choice lasts only for the instance', () => {
    const auth = setup(true, 'ready')
    expect(entry.mode.value).toBe('login')
    entry.chooseLocal(); expect(entry.mode.value).toBe('local')
    entry.showLogin(); expect(entry.mode.value).toBe('login')
    entry.chooseLocal(); entry.stop()
    entry = useEntryMode(auth); expect(entry.mode.value).toBe('login')
  })
  it('uses local immediately when Firebase is unconfigured', () => {
    setup(false); expect(entry.mode.value).toBe('local')
  })
  it('times out at eight seconds and still accepts late auth restoration', () => {
    vi.useFakeTimers(); const auth = setup()
    vi.advanceTimersByTime(7999); expect(entry.mode.value).toBe('checking')
    vi.advanceTimersByTime(1); expect(entry.mode.value).toBe('login'); expect(entry.timedOut.value).toBe(true)
    auth.user.value = { uid: 'u' }; expect(entry.mode.value).toBe('cloud')
  })
  it('cancels the timeout after restoration, local choice or disposal', () => {
    vi.useFakeTimers(); const auth = setup()
    auth.status.value = 'ready'; entry.chooseLocal()
    vi.advanceTimersByTime(9000); expect(entry.mode.value).toBe('local')
    entry.stop(); expect(vi.getTimerCount()).toBe(0)
  })
})
