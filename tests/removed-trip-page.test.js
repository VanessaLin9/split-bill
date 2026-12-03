import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import RemovedTripPage from '../src/components/RemovedTripPage.vue'
import source from '../src/components/RemovedTripPage.vue?raw'
import { translations } from '../src/config/translation'
import { mount, withRender } from './helpers/vueRenderer'

let view
const t = key => translations.zh[key]
afterEach(() => { view?.unmount(); view = null })
it('focuses the named removal page, offers explicit cloud/local/home/new/sign-out choices and never selects automatically', async () => {
  const select = vi.fn(), local = vi.fn(), home = vi.fn(), create = vi.fn(), signOut = vi.fn()
  view = mount(withRender(RemovedTripPage, source), { removed: { id: 'gone', name: 'Taipei' }, trips: [{ id: 'tokyo', name: 'Tokyo' }],
    localTrip: { name: 'Local notes' }, t, onSelect: select, onLocal: local, onHome: home, onNew: create, onSignOut: signOut })
  const heading = view.find('h1')[0]; heading.focus = vi.fn()
  await nextTick(); expect(heading.focus).toHaveBeenCalledOnce()
  expect(view.text()).toContain('你已經不在旅程「Taipei」'); expect(view.text()).toContain(t('tripRemovedHelp'))
  expect(select).not.toHaveBeenCalled(); expect(local).not.toHaveBeenCalled()
  const click = label => view.find('button').find(button => view.text(button) === label).props.onClick()
  click('Tokyo'); expect(select).toHaveBeenCalledWith('tokyo')
  click('本機 · Local notes'); expect(local).toHaveBeenCalledOnce()
  click(t('newTrip')); expect(create).toHaveBeenCalledOnce()
  click(t('backToTripHome')); expect(home).toHaveBeenCalledOnce()
  click(t('signOut')); expect(signOut).toHaveBeenCalledOnce()
  view.state.busy = true; await nextTick()
  expect(view.find('button').every(button => button.props.disabled)).toBe(true)
})
it.each(['zh', 'en'])('renders named and unnamed removals in %s, with an empty list and optional error', async locale => {
  const translate = key => translations[locale][key]
  for (const name of ['<Taipei>', '']) {
    const html = await renderToString(createSSRApp(RemovedTripPage, { removed: { id: 'gone', name }, trips: [], t: translate, error: 'unavailable' }))
    expect(html).not.toContain('undefined'); expect(html).toContain(translate('tripRemovedHelp'))
    expect(html).toContain(translate('accessWriteError')); expect(html).toContain(translate('newTrip'))
    if (name) expect(html).toContain('&lt;Taipei&gt;')
    else expect(html).toContain(translate('tripRemovedTitle'))
  }
})
