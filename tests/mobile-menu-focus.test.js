import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import MenuDialog from '../src/components/MenuDialog.vue'
import menuSource from '../src/components/MenuDialog.vue?raw'
import { mount, withRender } from './helpers/vueRenderer'
let view
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals() })
it('locks scroll, focuses the menu, traps Tab, closes with Escape and returns focus', async () => {
  const opener = { focus: vi.fn() }, first = { focus: vi.fn() }, last = { focus: vi.fn() }
  vi.stubGlobal('document', { activeElement: opener, body: { style: { overflow: 'auto' } } })
  const close = vi.fn()
  view = mount(withRender(MenuDialog, menuSource), { title: 'Settings', t: key => key, onClose: close })
  const panel = view.find('section')[0]
  panel.focus = vi.fn(); panel.querySelectorAll = () => [first, last]
  await nextTick(); expect(panel.focus).toHaveBeenCalledOnce(); expect(document.body.style.overflow).toBe('hidden')
  document.activeElement = last
  const forward = { key: 'Tab', preventDefault: vi.fn() }
  panel.props.onKeydown(forward); expect(forward.preventDefault).toHaveBeenCalledOnce(); expect(first.focus).toHaveBeenCalledOnce()
  document.activeElement = first
  const backward = { key: 'Tab', shiftKey: true, preventDefault: vi.fn() }
  panel.props.onKeydown(backward); expect(backward.preventDefault).toHaveBeenCalledOnce(); expect(last.focus).toHaveBeenCalledOnce()
  view.find('div')[0].props.onKeydown({ key: 'Escape', stopPropagation() {} }); expect(close).toHaveBeenCalledOnce()
  view.unmount(); view = null
  expect(document.body.style.overflow).toBe('auto'); expect(opener.focus).toHaveBeenCalledOnce()
})
