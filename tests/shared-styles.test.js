import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MemberCircle from '../src/components/MemberCircle.vue'
import Ticket from '../src/components/Ticket.vue'
import ticketSource from '../src/components/Ticket.vue?raw'
import mobileSource from '../src/components/MobileLayout.vue?raw'
import { validAmount, validExpense } from '../src/lib/expense'

const styleSource = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')

describe('shared redesign pieces', () => {
  it('uses the first full grapheme for member initials, including emoji', async () => {
    const html = await renderToString(createSSRApp(MemberCircle, { name: '🐧企鵝' }))
    expect(html).toContain('🐧')
    expect(html).not.toContain('�')
    expect(await renderToString(createSSRApp(MemberCircle, { name: 'alice' }))).toContain('A')
  })
  it('renders a ticket perforation before the amount', async () => {
    const html = await renderToString(createSSRApp(Ticket, { title: '查德', subtitle: '付給你', amount: 'NT$400' }))
    expect(html).toContain('ticket-perf')
    expect(html.indexOf('ticket-perf')).toBeLessThan(html.indexOf('ticket-amount'))
    expect(html).toContain('ticket-main')
    expect(ticketSource).toContain('ticket-main')
    expect(styleSource).toMatch(/\.ticket-main\s*\{\s*flex:\s*1/)
    expect(styleSource).toMatch(/\.ticket-amount\s*\{[^}]*min-width:\s*6\.5rem/)
  })
  it('keeps top and side safe-area padding on the mobile app shell', () => {
    expect(styleSource).toContain('padding-top: env(safe-area-inset-top)')
    expect(styleSource).toContain('padding-left: env(safe-area-inset-left)')
    expect(styleSource).toContain('padding-right: env(safe-area-inset-right)')
    expect(mobileSource).not.toContain('safe-area-inset-top')
    expect(mobileSource).not.toContain('safe-area-inset-left')
    expect(mobileSource).toContain('safe-area-inset-bottom')
  })
  it('separates amount validity from payer and participant checks', () => {
    const trip = { members: [{ id: 'a' }] }
    const draft = { amount: 1200, currency: 'TWD', paidBy: 'a', sharedWith: [] }
    expect(validAmount(draft)).toBe(true)
    expect(validExpense(draft, trip)).toBe(false)
    expect(validAmount({ ...draft, amount: 0 })).toBe(false)
  })
})
