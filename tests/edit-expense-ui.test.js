import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { mount, withRender } from './helpers/vueRenderer'
import EditExpenseDialog from '../src/components/EditExpenseDialog.vue'
import editSource from '../src/components/EditExpenseDialog.vue?raw'
import MenuDialog from '../src/components/MenuDialog.vue'
import menuSource from '../src/components/MenuDialog.vue?raw'
import ExpensesPanel from '../src/components/ExpensesPanel.vue'
import expensesSource from '../src/components/ExpensesPanel.vue?raw'
import { translations } from '../src/config/translation'

const t = key => translations.zh[key]
const trip = { baseCurrency: 'TWD', members: [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }], fxRates: {} }
const expense = { id: 'one', description: 'Meal', paidBy: 'b', sharedWith: ['a'], currency: 'KRW', amount: 15000, fxRate: 0.024, fxSource: 'manual', amountInBase: 360 }
let view
MenuDialog.render = withRender(MenuDialog, menuSource).render
const field = label => [...view.find('input'), ...view.find('select')].find(el => el.props['aria-label'] === t(label))
const button = label => view.find('button').find(el => view.text(el) === t(label))
const submit = () => view.find('form')[0].props.onSubmit({ preventDefault() {} })
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals() })

describe('expense editing popup', () => {
  it('shows an accessible edit icon in local/editable mode and emits the selected id', async () => {
    const onEdit = vi.fn()
    view = mount(withRender(ExpensesPanel, expensesSource), { expenses: [expense], trip, memberNames: { a: 'Alice', b: 'Bob' }, t, onEdit })
    const icon = view.find('button').find(el => el.props['aria-label'] === t('editExpense'))
    expect(icon.props.class).toContain('min-h-11'); expect(icon.props.class).toContain('min-w-11')
    icon.props.onClick(); expect(onEdit).toHaveBeenCalledWith('one')
    view.state.readOnly = true; await nextTick()
    expect(view.find('button')).toEqual([])
  })
  it('prefills every editable value and can save the unchanged historical currency without an official rate', async () => {
    const onSave = vi.fn()
    view = mount(withRender(EditExpenseDialog, editSource), { expense, trip, t, onSave })
    await nextTick()
    expect(field('description').props.value).toBe('Meal'); expect(field('payer').props.value).toBe('b')
    expect(field('currency').props.value).toBe('KRW'); expect(field('amount').props.value).toBe(15000)
    expect(view.find('input').filter(el => el.props.type === 'checkbox').map(el => el.props.checked)).toEqual([true, false])
    expect(button('saveChanges').props.disabled).toBe(false)
    field('description').props.onInput({ target: { value: 'Dinner' } })
    field('payer').props.onChange({ target: { value: 'a' } })
    view.find('input').filter(el => el.props.type === 'checkbox')[1].props.onChange()
    await nextTick(); submit()
    expect(onSave).toHaveBeenCalledWith('one', { description: 'Dinner', paidBy: 'a', sharedWith: ['a', 'b'], currency: 'KRW', amount: 15000 })
    expect(expense.description).toBe('Meal'); expect(expense.sharedWith).toEqual(['a'])
  })
  it('blocks Save and submit for a new currency without a rate or for a read-only dialog', async () => {
    const onSave = vi.fn()
    view = mount(withRender(EditExpenseDialog, editSource), { expense, trip, t, onSave })
    field('currency').props.onChange({ target: { value: 'USD' } }); await nextTick()
    expect(view.text()).toContain(t('noRateForExpense')); expect(button('saveChanges').props.disabled).toBe(true)
    submit(); expect(onSave).not.toHaveBeenCalled()
    field('currency').props.onChange({ target: { value: 'TWD' } }); await nextTick()
    expect(button('saveChanges').props.disabled).toBe(false)
    view.state.readOnly = true; await nextTick(); submit()
    expect(button('saveChanges').props.disabled).toBe(true); expect(onSave).not.toHaveBeenCalled()
  })
  it.each(['cancel', 'close', 'escape'])('%s discards the draft and returns focus without saving', async action => {
    const opener = { focus: vi.fn() }, onSave = vi.fn(), onClose = vi.fn()
    vi.stubGlobal('document', { activeElement: opener, body: { style: { overflow: 'auto' } } })
    const before = JSON.stringify(expense)
    view = mount(withRender(EditExpenseDialog, editSource), { expense, trip, t, onSave, onClose })
    const panel = view.find('section')[0]; panel.focus = vi.fn()
    await nextTick(); expect(document.body.style.overflow).toBe('hidden')
    field('description').props.onInput({ target: { value: 'Discard me' } }); await nextTick()
    if (action === 'escape') panel.parent.props.onKeydown({ key: 'Escape', stopPropagation() {} })
    else button(action).props.onClick()
    expect(onClose).toHaveBeenCalledOnce(); expect(onSave).not.toHaveBeenCalled(); expect(JSON.stringify(expense)).toBe(before)
    view.unmount(); view = null
    expect(document.body.style.overflow).toBe('auto'); expect(opener.focus).toHaveBeenCalledOnce()
  })
  it.each(['zh', 'en'])('renders all form labels in %s', async language => {
    const translate = key => translations[language][key]
    const html = await renderToString(createSSRApp(EditExpenseDialog, { expense, trip, t: translate }))
    expect(html).not.toContain('undefined')
    for (const key of ['editExpenseTitle', 'description', 'payer', 'currency', 'amount', 'participants', 'saveChanges', 'cancel', 'close']) expect(html).toContain(translate(key))
  })
})
