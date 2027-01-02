import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import AppSelect from '../src/components/AppSelect.vue'
import source from '../src/components/AppSelect.vue?raw'
import { mount, withRender, selectTrigger } from './helpers/vueRenderer'

let view, trigger
const options = [{ value: '', label: 'Unavailable', disabled: true }, { value: 7, label: 'Seven' },
  { value: '7', label: 'String seven' }, { value: 30, label: 'Thirty' }, { value: null, label: 'Unlimited' }]
function setup(props = {}, rect = { left: 20, top: 40, bottom: 84, width: 200 }) {
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerHeight: 667, innerWidth: 375 }))
  const change = vi.fn()
  view = mount(withRender(AppSelect, source), { options, placeholder: 'Choose', ariaLabel: 'Days', id: 'days', 'onUpdate:modelValue': change, ...props })
  trigger = selectTrigger(view)
  trigger.focus = vi.fn(); trigger.getBoundingClientRect = () => rect
  return change
}
async function key(value) {
  const event = { key: value, preventDefault: vi.fn(), stopPropagation: vi.fn() }
  trigger.props.onKeydown(event); await nextTick(); return event
}
const choices = () => view.find('li')
const active = () => choices().find(option => option.props.id === trigger.props['aria-activedescendant'])
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals() })

describe('AppSelect', () => {
  it('opens a labelled list in body, highlights selection, emits original types and returns focus', async () => {
    const change = setup({ modelValue: 7 })
    expect(trigger.props.id).toBe('days'); expect(trigger.props['aria-label']).toBe('Days')
    expect(trigger.props['aria-expanded']).toBe(false); expect(view.text(trigger)).toBe('Seven')
    trigger.props.onClick(); await nextTick()
    const list = view.find('ul')[0]
    expect(list.parent.type).toBe('body'); expect(list.props.role).toBe('listbox')
    expect(view.find('span', choices()[1]).some(el => String(el.props.class || '').includes('truncate'))).toBe(false)
    expect(view.find('span', choices()[1]).some(el => String(el.props.class || '').includes('break-words'))).toBe(true)
    expect(list.props.id).toBe(trigger.props['aria-controls']); expect(trigger.props['aria-expanded']).toBe(true)
    expect(choices()[1].props['aria-selected']).toBe(true); expect(choices()[2].props['aria-selected']).toBe(false)
    expect(view.text(choices()[1])).toContain('✓'); expect(active()).toBe(choices()[1])
    choices()[0].props.onClick({ stopPropagation() {} }); expect(change).not.toHaveBeenCalled()
    choices()[3].props.onClick({ stopPropagation() {} }); await nextTick()
    expect(change).toHaveBeenCalledWith(30); expect(view.find('ul')).toHaveLength(0); expect(trigger.focus).toHaveBeenCalledOnce()
    trigger.props.onClick(); await nextTick(); choices()[2].props.onClick({ stopPropagation() {} })
    expect(change).toHaveBeenLastCalledWith('7')
    await nextTick(); trigger.props.onClick(); await nextTick(); choices()[4].props.onClick({ stopPropagation() {} })
    expect(change).toHaveBeenLastCalledWith(null)
  })
  it.each(['Enter', ' ', 'ArrowDown'])('opens with %s, moves with arrows/Home/End, skips disabled options and selects with Enter', async opener => {
    const change = setup()
    await key(opener); expect(active()).toBe(choices()[1])
    await key('ArrowDown'); expect(active()).toBe(choices()[2])
    await key('End'); expect(active()).toBe(choices()[4])
    await key('ArrowUp'); expect(active()).toBe(choices()[3])
    await key('Home'); expect(active()).toBe(choices()[1])
    await key('ArrowUp'); expect(active()).toBe(choices()[1])
    await key('Enter'); expect(change).toHaveBeenCalledWith(7)
    expect(trigger.props['aria-expanded']).toBe(false)
  })
  it('closes on Escape, Tab, blur and outside pointer; Escape does not dismiss the containing dialog', async () => {
    const change = setup()
    await key('ArrowDown')
    const escape = await key('Escape')
    expect(escape.stopPropagation).toHaveBeenCalledOnce(); expect(trigger.focus).toHaveBeenCalledOnce()
    await key('Enter'); const tab = await key('Tab')
    expect(trigger.props['aria-expanded']).toBe(false); expect(tab.preventDefault).not.toHaveBeenCalled()
    expect(tab.stopPropagation).not.toHaveBeenCalled()
    await key('Enter'); document.dispatchEvent(new Event('pointerdown')); await nextTick()
    expect(trigger.props['aria-expanded']).toBe(false)
    await key('Enter'); trigger.props.onBlur(); await nextTick()
    expect(trigger.props['aria-expanded']).toBe(false); expect(change).not.toHaveBeenCalled()
  })
  it('stays disabled, including inside disabled fieldsets, and closes when disabled while open', async () => {
    setup({ disabled: true }); trigger.props.onClick(); await key('Enter')
    expect(view.find('ul')).toHaveLength(0); expect(trigger.props.disabled).toBe(true)
    view.state.disabled = false; await nextTick()
    trigger.matches = () => true; trigger.props.onClick(); await nextTick()
    expect(view.find('ul')).toHaveLength(0)
    trigger.matches = () => false; trigger.props.onClick(); await nextTick()
    expect(view.find('ul')).toHaveLength(1)
    view.state.disabled = true; await nextTick(); expect(view.find('ul')).toHaveLength(0)
  })
  it('opens below with scroll limits, flips above near the bottom, and fits a narrow visual viewport', async () => {
    setup(); trigger.props.onClick(); await nextTick()
    let style = view.find('ul')[0].props.style
    expect(style.top).toBe('88px'); expect(parseFloat(style.maxHeight)).toBeLessThanOrEqual(280)
    expect(view.find('ul')[0].props.class).toContain('z-[100]'); expect(trigger.props.class).toContain('min-h-12')
    trigger.getBoundingClientRect = () => ({ top: 600, bottom: 644, left: 340, width: 200 })
    window.dispatchEvent(new Event('resize')); await nextTick()
    style = view.find('ul')[0].props.style
    expect(style.top).toBeUndefined(); expect(style.bottom).toBe('71px')
    expect(parseFloat(style.left) + parseFloat(style.width)).toBeLessThanOrEqual(363)
    window.visualViewport = Object.assign(new EventTarget(), { height: 300, width: 260, offsetTop: 20, offsetLeft: 0 })
    window.dispatchEvent(new Event('resize')); await nextTick()
    expect(parseFloat(view.find('ul')[0].props.style.width)).toBeLessThanOrEqual(236)
  })
  it('handles no enabled options without emitting or leaving listeners behind', async () => {
    const change = setup({ options: [{ value: 1, label: 'One', disabled: true }] })
    const removeDocument = vi.spyOn(document, 'removeEventListener'), removeWindow = vi.spyOn(window, 'removeEventListener')
    await key('Enter'); await key('End'); await key('Enter'); expect(change).not.toHaveBeenCalled()
    view.unmount(); view = null
    expect(removeDocument).toHaveBeenCalledWith('pointerdown', expect.any(Function))
    expect(removeWindow).toHaveBeenCalledWith('scroll', expect.any(Function), true)
  })
})
