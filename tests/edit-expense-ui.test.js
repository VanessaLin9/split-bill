import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { mount, withRender, selectOption } from './helpers/vueRenderer'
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
const field = label => [...view.find('input'), ...view.find('button')].find(el => el.props['aria-label'] === t(label))
const button = label => view.find('button').find(el => view.text(el) === t(label) || el.props['aria-label'] === t(label))
const radios = () => view.find('button').filter(el => el.props.role === 'radio')
const checks = () => view.find('button').filter(el => el.props.role === 'checkbox')
const submit = () => view.find('form')[0].props.onSubmit({ preventDefault() {} })
afterEach(() => { view?.unmount(); view = null; vi.unstubAllGlobals() })

describe('expense editing popup', () => {
  it('shows an accessible edit icon in local/editable mode and emits the selected id', async () => {
    const onEdit = vi.fn()
    view = mount(withRender(ExpensesPanel, expensesSource), { expenses: [expense], trip, memberNames: { a: 'Alice', b: 'Bob' }, t, onEdit })
    view.find('button')[0].props.onClick(); await nextTick()
    const icon = view.find('button').find(el => el.props['aria-label'] === t('editExpense'))
    expect(icon.props.class).toContain('min-h-11'); expect(icon.props.class).toContain('min-w-11')
    icon.props.onClick(); expect(onEdit).toHaveBeenCalledWith('one')
    view.state.readOnly = true; await nextTick()
    expect(view.find('button').some(el => el.props['aria-label'] === t('editExpense'))).toBe(false)
    expect(view.find('button').some(el => el.props['aria-label'] === t('removeExpense'))).toBe(false)
  })
  it('prefills every editable value and can save the unchanged historical currency without an official rate', async () => {
    const onSave = vi.fn()
    view = mount(withRender(EditExpenseDialog, editSource), { expense, trip, t, onSave })
    await nextTick()
    expect(field('description').props.value).toBe('Meal')
    expect(radios().find(el => el.props['aria-checked'] === 'true').props['aria-label']).toBe('Bob')
    expect(view.text(field('currency'))).toContain('KRW'); expect(field('amount').props.value).toBe(15000)
    expect(checks().map(el => el.props['aria-checked'])).toEqual(['true', 'false'])
    expect(button('saveChanges').props.disabled).toBe(false)
    field('description').props.onInput({ target: { value: 'Dinner' } })
    radios().find(el => el.props['aria-label'] === 'Alice').props.onClick()
    checks()[1].props.onClick()
    await nextTick(); submit()
    expect(onSave).toHaveBeenCalledWith('one', { description: 'Dinner', paidBy: 'a', sharedWith: ['a', 'b'], currency: 'KRW', amount: 15000 })
    expect(expense.description).toBe('Meal'); expect(expense.sharedWith).toEqual(['a'])
  })
  it('blocks Save and submit for a new currency without a rate or for a read-only dialog', async () => {
    const onSave = vi.fn()
    view = mount(withRender(EditExpenseDialog, editSource), { expense, trip, t, onSave })
    await selectOption(view, t('currency'), 'USD')
    expect(view.text()).toContain(t('noRateForExpense')); expect(button('saveChanges').props.disabled).toBe(true)
    submit(); expect(onSave).not.toHaveBeenCalled()
    await selectOption(view, t('currency'), 'TWD')
    expect(button('saveChanges').props.disabled).toBe(false)
    view.state.readOnly = true; await nextTick(); submit()
    expect(button('saveChanges').props.disabled).toBe(true); expect(onSave).not.toHaveBeenCalled()
  })
  it.each(['close', 'escape'])('%s discards the draft and returns focus without saving', async action => {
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
  it('marks missing participants without treating a valid amount as an amount error', async () => {
    view = mount(withRender(EditExpenseDialog, editSource), { expense: { ...expense, amount: 1200, currency: 'TWD', sharedWith: ['a', 'b'] }, trip, t })
    await nextTick()
    checks().forEach(input => { if (input.props['aria-checked'] === 'true') input.props.onClick() })
    await nextTick()
    expect(field('amount').props.class).not.toContain('field-error')
    expect(field('amount').props['aria-invalid']).toBe(false)
    expect(view.find('fieldset')[0].props.class).toContain('border-danger')
    expect(view.text()).toContain(t('invalidExpense'))
    field('amount').props.onInput({ target: { value: '0' } }); await nextTick()
    expect(field('amount').props.class).toContain('field-error')
  })
  it.each(['zh', 'en'])('renders all form labels in %s', async language => {
    const translate = key => translations[language][key]
    const html = await renderToString(createSSRApp(EditExpenseDialog, { expense, trip, t: translate }))
    expect(html).not.toContain('undefined')
    for (const key of ['editExpenseTitle', 'description', 'payer', 'currency', 'amount', 'participants', 'saveChanges', 'close']) expect(html).toContain(translate(key))
  })
})
