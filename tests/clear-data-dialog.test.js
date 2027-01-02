import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ClearDataDialog from '../src/components/ClearDataDialog.vue'
import dialogSource from '../src/components/ClearDataDialog.vue?raw'
import MenuDialog from '../src/components/MenuDialog.vue'
import menuSource from '../src/components/MenuDialog.vue?raw'
import { translations } from '../src/config/translation'
import { mount, withRender } from './helpers/vueRenderer'

let view
afterEach(() => { view?.unmount(); vi.unstubAllGlobals() })
function setup(name, language = 'zh') {
  MenuDialog.render = withRender(MenuDialog, menuSource).render
  const onConfirm = vi.fn(), onCancel = vi.fn(), t = key => translations[language][key]
  view = mount(withRender(ClearDataDialog, dialogSource), { name, t, onConfirm, onCancel })
  return { onConfirm, onCancel, t }
}
const submit = () => view.find('form')[0].props.onSubmit({ preventDefault() {} })
const confirmButton = () => view.find('button').find(button => button.props.type === 'submit')
async function type(value) {
  view.find('input')[0].props.onInput({ target: { value } }); await nextTick()
}

describe('clear data confirmation', () => {
  it('requires the exact case and characters, trims surrounding whitespace, and guards keyboard submit', async () => {
    const { onConfirm, t } = setup('  Tokyo 日本  ')
    expect(view.text()).toContain(t('clearDataPrompt').replace('{name}', 'Tokyo 日本'))
    expect(view.text()).toContain(t('confirmClearAllData'))
    for (const value of ['', 'Tokyo', 'tokyo 日本', 'Tokyo  日本', 'Tokyo 日本!']) {
      await type(value)
      expect(confirmButton().props.disabled).toBe(true)
      submit(); expect(onConfirm).not.toHaveBeenCalled()
    }
    await type(' \tTokyo 日本 \n')
    expect(confirmButton().props.disabled).toBe(false)
    expect(onConfirm).not.toHaveBeenCalled()
    submit(); expect(onConfirm).toHaveBeenCalledOnce(); expect(onConfirm).toHaveBeenCalledWith('Tokyo 日本')
  })

  it.each([['zh', ''], ['en', '   '], ['zh', undefined]])('shows and requires a fallback word for an unnamed trip (%s, %s)', async (language, name) => {
    const { t, onConfirm } = setup(name, language)
    expect(view.text()).toContain(t('clearDataPrompt').replace('{name}', t('clearDataWord')))
    submit(); expect(onConfirm).not.toHaveBeenCalled()
    await type(t('clearDataWord')); expect(confirmButton().props.disabled).toBe(false)
    submit(); expect(onConfirm).toHaveBeenCalledWith(t('clearDataWord'))
  })

  it('cancels by button or Escape and resets input when the required name changes', async () => {
    const { onConfirm, onCancel, t } = setup('Tokyo')
    await type('Tokyo')
    view.state.name = 'Taipei'; await nextTick()
    expect(view.find('input')[0].props.value).toBe('')
    expect(confirmButton().props.disabled).toBe(true)
    view.find('button').find(button => view.text(button) === t('cancel')).props.onClick()
    view.find('div').find(div => div.props.onKeydown).props.onKeydown({ key: 'Escape', stopPropagation() {} })
    expect(onCancel).toHaveBeenCalledTimes(2); expect(onConfirm).not.toHaveBeenCalled()
  })

  it('ignores Enter and Escape while IME is composing', async () => {
    const { onConfirm, onCancel } = setup('Tokyo')
    await type('Tokyo')
    const preventDefault = vi.fn()
    view.find('form')[0].props.onKeydown({ key: 'Enter', isComposing: true, keyCode: 229, preventDefault })
    expect(preventDefault).toHaveBeenCalled()
    submit(); expect(onConfirm).toHaveBeenCalledOnce()
    view.find('div').find(div => div.props.onKeydown).props.onKeydown({ key: 'Escape', isComposing: true, keyCode: 229, stopPropagation() {} })
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('focuses the dialog, traps Tab, restores focus and releases the scroll lock', async () => {
    const previous = { focus: vi.fn() }
    const document = { activeElement: previous, body: { style: { overflow: 'auto' } } }
    vi.stubGlobal('document', document)
    setup('Tokyo')
    const panel = view.find('section')[0]
    panel.focus = vi.fn()
    const first = { focus: vi.fn() }, last = { focus: vi.fn() }
    panel.querySelectorAll = () => [first, last]
    await nextTick()
    expect(panel.focus).toHaveBeenCalled(); expect(document.body.style.overflow).toBe('hidden')
    document.activeElement = last
    const preventDefault = vi.fn()
    panel.props.onKeydown({ key: 'Tab', shiftKey: false, preventDefault })
    expect(first.focus).toHaveBeenCalled(); expect(preventDefault).toHaveBeenCalled()
    document.activeElement = first
    panel.props.onKeydown({ key: 'Tab', shiftKey: true, preventDefault })
    expect(last.focus).toHaveBeenCalled()
    view.unmount(); view = null
    expect(previous.focus).toHaveBeenCalled(); expect(document.body.style.overflow).toBe('auto')
  })
})
