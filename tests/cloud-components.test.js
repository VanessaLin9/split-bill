import { describe, expect, it } from 'vitest'
import * as Vue from 'vue'
import { createRenderer, createSSRApp, nextTick, ssrContextKey } from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import { compile } from '@vue/compiler-dom'
import dialogSource from '../src/components/SyncDialog.vue?raw'
import { renderToString } from 'vue/server-renderer'
import AuthButton from '../src/components/AuthButton.vue'
import SyncDialog, { dialogChoices } from '../src/components/SyncDialog.vue'
import TripSwitcher from '../src/components/TripSwitcher.vue'
import { translations } from '../src/config/translation'
const t = language => key => translations[language][key]

// Small Vue host renderer: verify actual event handlers without adding a DOM dependency.
function mount(component, props) {
  const node = type => ({ type, props: {}, children: [], focus() {} })
  const renderer = createRenderer({
    createElement: node, createText: text => ({ ...node('#text'), text }), createComment: text => ({ ...node('#comment'), text }),
    setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text },
    patchProp: (el, key, old, value) => { el.props[key] = value },
    insert: (el, parent) => { el.parent = parent; parent.children.push(el) },
    remove: el => { el.parent.children = el.parent.children.filter(child => child !== el) },
    parentNode: el => el.parent, nextSibling: () => null,
  })
  const root = node('root')
  // Vitest transforms SFCs for SSR; compile only the template for host-renderer events.
  const { descriptor } = parse(dialogSource)
  const bindings = compileScript(descriptor, { id: 'dialog-test' }).bindings
  const { code } = compile(descriptor.template.content, { mode: 'function', prefixIdentifiers: true, bindingMetadata: bindings })
  const render = new Function('Vue', code)(Vue)
  const app = renderer.createApp({ ...component, render }, props)
  app.provide(ssrContextKey, {})
  app.mount(root)
  function find(type, el = root) { return [...(el.type === type ? [el] : []), ...el.children.flatMap(child => find(type, child))] }
  return { find, unmount: () => app.unmount() }
}

describe('optional auth and migration UI', () => {
  it('hides the auth UI completely when unconfigured', async () => {
    const html = await renderToString(createSSRApp(AuthButton, { configured: false, t: t('en') }))
    expect(html).not.toContain('button')
    expect(html).not.toContain('Google')
  })
  it.each(['zh', 'en'])('shows Google-only sign-in, then compact user information in %s', async language => {
    const props = { configured: true, t: t(language) }
    const signedOut = await renderToString(createSSRApp(AuthButton, props))
    expect(signedOut).toContain(t(language)('googleSignIn'))
    const signedIn = await renderToString(createSSRApp(AuthButton, { ...props, user: { displayName: 'Vanessa', email: 'v@example.com', photoURL: 'avatar.png' } }))
    expect(signedIn).toContain('Vanessa'); expect(signedIn).toContain('v@example.com'); expect(signedIn).toContain('avatar.png')
    expect(signedIn).toContain(t(language)('signOut'))
  })
  it.each(['needs-upload-prompt', 'conflict-prompt', 'new-upload-prompt'])('emits each choice from the %s dialog', async type => {
    const choices = []
    const view = mount(SyncDialog, { plan: { type }, t: t('en'), onChoose: value => choices.push(value) })
    await nextTick()
    view.find('button').forEach(button => button.props.onClick())
    expect(choices).toEqual(type === 'conflict-prompt' ? ['cloud', 'new', 'overwrite'] : dialogChoices(type).map(choice => choice.value))
    expect(view.find('button').some(button => button.props['aria-label'] === t('en')('close'))).toBe(false)
    view.unmount()
  })
  it('translates all dialog and status text in both languages', async () => {
    for (const language of ['zh', 'en']) {
      for (const type of ['needs-upload-prompt', 'conflict-prompt', 'new-upload-prompt']) {
        const html = await renderToString(createSSRApp(SyncDialog, { plan: { type }, t: t(language) }))
        expect(html).toContain('role="dialog"')
        expect(html).toContain(t(language)('migrationTitle'))
        for (const choice of dialogChoices(type)) expect(html).toContain(t(language)(choice.label))
        expect(html).not.toContain('undefined')
      }
      const html = await renderToString(createSSRApp(TripSwitcher, { trips: [], status: 'error', t: t(language) }))
      expect(html).toContain(t(language)('syncError'))
      expect(html).toContain(t(language)('retrySync'))
    }
    expect(Object.keys(translations.zh).sort()).toEqual(Object.keys(translations.en).sort())
  })
})
