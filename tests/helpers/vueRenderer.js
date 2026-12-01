import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import { compile } from '@vue/compiler-dom'

// Vitest compiles SFCs for SSR; compile the same template for interaction tests.
export function withRender(component, source) {
  const { descriptor } = parse(source), bindings = compileScript(descriptor, { id: 'interaction' }).bindings
  const { code } = compile(descriptor.template.content, { mode: 'function', prefixIdentifiers: true, bindingMetadata: bindings })
  return { ...component, render: new Function('Vue', code)(Vue) }
}

export function mount(component, props = {}) {
  const node = type => ({ type, props: {}, children: [] })
  const renderer = Vue.createRenderer({
    createElement: node, createText: text => ({ ...node('#text'), text }), createComment: () => node('#comment'),
    setText: (el, text) => { el.text = text }, setElementText: (el, text) => { el.text = text; el.children = [] },
    patchProp: (el, key, old, value) => { el.props[key] = value },
    insert(el, parent, anchor) {
      if (el.parent) el.parent.children = el.parent.children.filter(c => c !== el)
      el.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(el); else parent.children.splice(index, 0, el)
    },
    remove: el => { if (el?.parent) el.parent.children = el.parent.children.filter(child => child !== el) },
    parentNode: el => el.parent, nextSibling: el => el.parent?.children[el.parent.children.indexOf(el) + 1] || null,
  })
  const root = node('root'), state = Vue.reactive({ ...props })
  const app = renderer.createApp({ render: () => Vue.h(component, state) })
  app.provide(Vue.ssrContextKey, {}); app.mount(root)
  const find = (type, el = root) => [...(el.type === type ? [el] : []), ...el.children.flatMap(child => find(type, child))]
  const text = (el = root) => [el.text || '', ...el.children.map(text)].join('')
  return { find, text, state, unmount: () => app.unmount() }
}
