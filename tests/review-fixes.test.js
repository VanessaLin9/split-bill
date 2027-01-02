import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { mount, withRender } from './helpers/vueRenderer'
import AddExpensePanel from '../src/components/AddExpensePanel.vue'
import addSource from '../src/components/AddExpensePanel.vue?raw'
import EditExpenseDialog from '../src/components/EditExpenseDialog.vue'
import editSource from '../src/components/EditExpenseDialog.vue?raw'
import MemberPickRow from '../src/components/MemberPickRow.vue'
import pickSource from '../src/components/MemberPickRow.vue?raw'
import MobileHeader from '../src/components/MobileHeader.vue'
import headerSource from '../src/components/MobileHeader.vue?raw'
import MenuDialog from '../src/components/MenuDialog.vue'
import menuSource from '../src/components/MenuDialog.vue?raw'
import MembersPanel from '../src/components/MembersPanel.vue'
import MyAccountPanel from '../src/components/MyAccountPanel.vue'
import { translations } from '../src/config/translation'

const styleSource = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
const tailwindSource = readFileSync(new URL('../src/assets/tailwind.css', import.meta.url), 'utf8')
const desktopSource = readFileSync(new URL('../src/components/DesktopLayout.vue', import.meta.url), 'utf8')
const t = key => translations.zh[key]
const trip = { baseCurrency: 'TWD', members: [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }], fxRates: {} }
MenuDialog.render = withRender(MenuDialog, menuSource).render

describe('review fixes', () => {
  it('keeps the amount field large, at least 16px, and shrinks a long figure', async () => {
    expect(tailwindSource).toContain('input.mobile-amount-input { font-size: var(--mobile-amount-size, 2.5rem)')
    expect(styleSource).toContain('font-size: var(--mobile-amount-size, 2.5rem)')
    const html = await renderToString(createSSRApp(AddExpensePanel, {
      amount: '12345678.90', paidBy: 'a', sharedWith: ['a'], currency: 'TWD', trip, members: trip.members, t,
    }))
    expect(html).toContain('--mobile-amount-size:1.5rem')
    const short = await renderToString(createSSRApp(AddExpensePanel, {
      amount: '1200', paidBy: 'a', sharedWith: ['a'], currency: 'TWD', trip, members: trip.members, t,
    }))
    expect(short).toContain('--mobile-amount-size:2.5rem')
    const edit = await renderToString(createSSRApp(EditExpenseDialog, {
      expense: { id: 'e', description: 'Meal', paidBy: 'a', sharedWith: ['a'], currency: 'TWD', amount: '12345678.90' }, trip, t,
    }))
    expect(edit).toContain('--mobile-amount-size:1.5rem')
    expect(addSource).toContain('mobile-amount-input')
    expect(editSource).toContain('mobile-amount-input')
  })

  it('keeps ticket dashes inside dialogs without negative overflow or page-colored notches', () => {
    expect(styleSource).not.toContain('margin: 0.35rem -1rem')
    expect(styleSource).toContain('.dialog-panel .mobile-ticket-cut')
    expect(styleSource).toContain('.dialog-panel .mobile-ticket-cut::before')
    expect(styleSource).toMatch(/\.dialog-panel \.mobile-ticket-cut::before,\s*\.dialog-panel \.mobile-ticket-cut::after \{ display: none; \}/)
    expect(editSource).toContain('mobile-ticket-cut')
  })

  it('moves focus to the rename field so the trip menu can still close', async () => {
    const view = mount(withRender(MobileHeader, headerSource), {
      configured: false, user: null, name: '首爾五日', role: 'owner', readOnly: false, trips: [], t, language: 'zh',
    })
    view.find('button').find(button => button.props['aria-label'] === t('myTrips')).props.onClick()
    await nextTick()
    view.find('button').find(button => view.text(button).includes(t('renameTrip'))).props.onClick()
    await nextTick(); await nextTick()
    const input = view.find('input').find(field => field.props.id === 'mobile-trip-name')
    expect(input).toBeTruthy()
    expect(input.focused).toBe(true)
    expect(menuSource).toContain('@keydown.esc.stop="onEsc"')
    expect(menuSource).toContain('trapFocus')
    view.unmount()
  })

  it('shows a visible focus style on the amount and item fields', () => {
    expect(styleSource).toContain('.mobile-amount-input:focus-visible { outline: 2px solid var(--focus)')
    expect(styleSource).toContain('.mobile-item-input:focus-visible { outline: 2px solid var(--focus)')
    expect(styleSource).toContain('.mobile-amount-row:focus-within { border-bottom-color: var(--focus); }')
    expect(styleSource).not.toContain('.mobile-amount-input:focus { outline: none; }')
    expect(styleSource).not.toContain('.mobile-item-input:focus { outline: none; }')
  })

  it('lets the first payer option take focus when the saved payer is gone', async () => {
    const html = await renderToString(createSSRApp(MemberPickRow, {
      members: [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }], modelValue: 'missing', label: '付款人',
    }))
    expect(html).toMatch(/aria-label="Alice"[^>]*tabindex="0"|tabindex="0"[^>]*aria-label="Alice"/)
    expect(html).toMatch(/aria-label="Bob"[^>]*tabindex="-1"|tabindex="-1"[^>]*aria-label="Bob"/)
    const view = mount(withRender(MemberPickRow, pickSource), {
      members: [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }], modelValue: 'missing', label: '付款人',
    })
    const radios = view.find('button').filter(button => button.props.role === 'radio')
    expect(radios[0].props.tabindex).toBe(0)
    expect(radios[1].props.tabindex).toBe(-1)
    view.unmount()
  })

  it('uses one members list and a two-column account dialog on desktop', async () => {
    const members = await renderToString(createSSRApp(MembersPanel, {
      members: [{ id: 'a', name: 'Alice' }], newMember: '', t, readOnly: false,
    }))
    expect(members).toContain(t('addMember'))
    expect(members).not.toContain(t('memberManagement'))
    expect(members).toContain('>Alice</p>')
    const mine = await renderToString(createSSRApp(MyAccountPanel, {
      members: trip.members, expenses: [{ id: 'e', description: 'Lunch', amount: 10, currency: 'TWD', amountInBase: 10, paidBy: 'a', sharedWith: ['a', 'b'] }],
      myClaimId: 'a', memberNames: { a: 'Alice', b: 'Bob' }, trip, displayCurrency: 'TWD', t,
    }))
    expect(mine).toContain('is-desktop')
    expect(mine).toContain(t('minePaid'))
    expect(mine).toContain(t('mineExpenses'))
    expect(mine).not.toContain(`>${t('tabMine')}`)
    expect(desktopSource).toContain(':title="t(\'memberManagement\')"')
    expect(desktopSource).toContain('wide')
    expect(styleSource).toContain('.dialog-wide { max-width: 45rem; }')
    expect(styleSource).toContain('.mine-board.is-desktop')
  })

  it('clamps circle names to two lines and keeps the full name on the control', async () => {
    expect(styleSource).toContain('font-size: 11px')
    expect(styleSource).toContain('-webkit-line-clamp: 2')
    expect(styleSource).toContain('[data-page] .member-pick-name')
    const html = await renderToString(createSSRApp(MemberPickRow, {
      members: [{ id: 'a', name: 'Alexandrina Montgomery-Featherstonehaugh' }], modelValue: 'a', label: '付款人',
    }))
    expect(html).toContain('title="Alexandrina Montgomery-Featherstonehaugh"')
    expect(html).toContain('aria-label="Alexandrina Montgomery-Featherstonehaugh"')
    expect(html).toContain('member-pick-name')
  })

  it('keeps desktop member and account dialog titles fixed while the body scrolls', () => {
    expect(menuSource).toContain('flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden')
    expect(desktopSource).toContain('id="desktop-members" class="dialog-scroll"')
    expect(desktopSource).toContain('class="dialog-scroll"')
    expect(styleSource).toContain('.dialog-scroll')
    expect(styleSource).toContain('overflow-y: auto')
    expect(styleSource).toContain('overflow-x: hidden')
  })

  it('lays out the desktop account dialog with settlement rows and two-line expenses', async () => {
    const html = await renderToString(createSSRApp(MyAccountPanel, {
      members: trip.members,
      expenses: [
        { id: 'e', description: 'Lunch', amount: 10, currency: 'USD', amountInBase: 310, paidBy: 'a', sharedWith: ['a', 'b'] },
        { id: 'f', description: 'Train', amount: 20, currency: 'TWD', amountInBase: 20, paidBy: 'b', sharedWith: ['a', 'b'] },
      ],
      myClaimId: 'a', memberNames: { a: 'Alice', b: 'Bob' }, trip: { ...trip, fxRates: { USD: { rate: 32, source: 'official' } } }, displayCurrency: 'TWD', t,
    }))
    expect(html).toContain(t('mineSettlements'))
    expect(html).toContain('Bob付給你')
    expect(html).toContain(t('minePaid'))
    expect(html).toContain(t('mineShare'))
    expect(html).toContain('mine-expense-row')
    expect(html).toContain(t('minePaidThis'))
    expect(html).toContain('Bob')
    expect(html).toContain('約 ')
    expect(html).toContain('Lunch')
  })
})
