import { describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MemberCircle from '../src/components/MemberCircle.vue'
import Ticket from '../src/components/Ticket.vue'
import { validAmount, validExpense } from '../src/lib/expense'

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
  })
  it('separates amount validity from payer and participant checks', () => {
    const trip = { members: [{ id: 'a' }] }
    const draft = { amount: 1200, currency: 'TWD', paidBy: 'a', sharedWith: [] }
    expect(validAmount(draft)).toBe(true)
    expect(validExpense(draft, trip)).toBe(false)
    expect(validAmount({ ...draft, amount: 0 })).toBe(false)
  })
})
