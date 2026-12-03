import { describe, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MembersPanel from '../src/components/MembersPanel.vue'
import source from '../src/components/MembersPanel.vue?raw'
import { tabs } from '../src/config/tabs'
import { translations } from '../src/config/translation'
import { mount, withRender } from './helpers/vueRenderer'

const props = { members: [{ id: 'a', name: 'Alice' }], newMember: '', cloudTrip: true,
  user: { uid: 'viewer' }, role: 'viewer', readOnly: true, myClaimId: '', t: key => translations.zh[key] }

describe('member icon and claim controls', () => {
  it('uses the same complete two-person icon in the tab and header', async () => {
    const html = await renderToString(createSSRApp(MembersPanel, props))
    const path = tabs.find(tab => tab.key === 'members').iconPath
    expect(path).toContain('M13 7a4 4 0 11-8 0 4 4 0 018 0z')
    expect(html).toContain(`stroke-width="2" d="${path}"`)
    expect(html).toContain('viewBox="0 0 24 24"')
    expect(html).toContain('stroke-linecap="round" stroke-linejoin="round"')
  })
  it.each(['zh', 'en'])('offers an accent claim button to a read-only viewer and emits the same member id in %s', async language => {
    const onClaim = vi.fn()
    const view = mount(withRender(MembersPanel, source), { ...props, t: key => translations[language][key], onClaim })
    const button = view.find('button').find(button => view.text(button) === translations[language].claimMember)
    expect(button).toBeTruthy()
    expect(button.props.class).toContain('min-h-11')
    expect(button.props.class).toContain('bg-blue-600')
    button.props.onClick()
    expect(onClaim).toHaveBeenCalledOnce()
    expect(onClaim).toHaveBeenCalledWith('a')
    view.state.claimBusy = true; await nextTick()
    expect(button.props.disabled).toBe(true)
    view.unmount()
  })
  it.each([
    { cloudTrip: false }, { user: null }, { myClaimId: 'other' },
    { members: [{ id: 'a', name: 'Alice', claimedBy: 'someone' }] },
  ])('keeps the existing claim restrictions for %o', async overrides => {
    const html = await renderToString(createSSRApp(MembersPanel, { ...props, ...overrides }))
    expect(html).not.toContain('>認領</button>')
  })
})
