import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, effectScope, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { useToast } from '../src/composable/useToast'
import ToastHost from '../src/components/ToastHost.vue'
import source from '../src/components/ToastHost.vue?raw'
import { mount, withRender } from './helpers/vueRenderer'
import { translations } from '../src/config/translation'

afterEach(() => vi.useRealTimers())
it('auto-dismisses at four seconds, supports tap dismissal, and clears timers on scope disposal', async () => {
  vi.useFakeTimers()
  const scope = effectScope(), toast = scope.run(() => useToast())
  const Host = withRender(ToastHost, source)
  const view = mount({ render: () => h(Host, { toasts: toast.toasts.value, t: key => translations.zh[key], onDismiss: toast.dismiss }) })
  toast.show('tripDeletedToast', { name: 'Taipei' }); await nextTick()
  expect(view.text()).toContain('旅程 Taipei 已刪除')
  expect(view.find('div')[0].props.role).toBe('alert'); expect(view.find('div')[0].props['aria-live']).toBe('assertive')
  await vi.advanceTimersByTimeAsync(3999); expect(toast.toasts.value).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(1); expect(view.find('button')).toHaveLength(0)
  toast.show('tripDeletedToast', { name: 'Tokyo' }); await nextTick()
  view.find('button')[0].props.onClick(); await nextTick()
  expect(toast.toasts.value).toEqual([]); expect(vi.getTimerCount()).toBe(0)
  toast.show('tripDeletedToast'); scope.stop()
  expect(toast.toasts.value).toEqual([]); expect(vi.getTimerCount()).toBe(0)
  view.unmount()
})
it.each(['zh', 'en'])('renders translated names safely in %s with safe-area padding', async locale => {
  const html = await renderToString(createSSRApp(ToastHost, { toasts: [{ id: 1, key: 'tripDeletedToast', params: { name: '<Taipei>' } },
    { id: 2, key: 'tripDeletedToast', params: { name: '' } }], t: key => translations[locale][key] }))
  expect(html).toContain('&lt;Taipei&gt;'); expect(html).toContain(translations[locale].untitled)
  expect(html).not.toContain('undefined'); expect(source).toContain('env(safe-area-inset-bottom)')
})
