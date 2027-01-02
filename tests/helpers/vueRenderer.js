import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'
import { compile } from '@vue/compiler-dom'
import AppSelect from '../../src/components/AppSelect.vue'
import selectSource from '../../src/components/AppSelect.vue?raw'
import MemberCircle from '../../src/components/MemberCircle.vue'
import circleSource from '../../src/components/MemberCircle.vue?raw'
import Ticket from '../../src/components/Ticket.vue'
import ticketSource from '../../src/components/Ticket.vue?raw'
import MemberPickRow from '../../src/components/MemberPickRow.vue'
import pickSource from '../../src/components/MemberPickRow.vue?raw'
import EntryCard from '../../src/components/EntryCard.vue'
import entryCardSource from '../../src/components/EntryCard.vue?raw'

// Vitest compiles SFCs for SSR; compile the same template for interaction tests.
export function withRender(component, source) {
  const { descriptor } = parse(source), bindings = compileScript(descriptor, { id: 'interaction' }).bindings
  const { code } = compile(descriptor.template.content, { mode: 'function', prefixIdentifiers: true, bindingMetadata: bindings })
  return { ...component, render: new Function('Vue', code)(Vue) }
}

export function mount(component, props = {}) {
  const node = type => ({ type, props: {}, children: [] })
  // Give teleported dropdowns a separate body so clipping/layering is preserved.
  AppSelect.render = withRender(AppSelect, selectSource).render
  MemberCircle.render = withRender(MemberCircle, circleSource).render
  Ticket.render = withRender(Ticket, ticketSource).render
  MemberPickRow.render = withRender(MemberPickRow, pickSource).render
  EntryCard.render = withRender(EntryCard, entryCardSource).render
  const body = node('body')
  const renderer = Vue.createRenderer({
    querySelector: selector => selector === 'body' ? body : null,
    createElement: type => ({ ...node(type), focus() { this.focused = true } }), createText: text => ({ ...node('#text'), text }), createComment: () => node('#comment'),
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
  const find = (type, el) => !el ? [...find(type, root), ...find(type, body)] : [...(el.type === type ? [el] : []), ...el.children.flatMap(child => find(type, child))]
  const text = (el) => !el ? text(root) + text(body) : [el.text || '', ...el.children.map(text)].join('')
  return { find, text, state, unmount: () => app.unmount() }
}

export function selectTrigger(view, label) {
  return view.find('button').find(el => el.props['aria-haspopup'] === 'listbox' && (!label || el.props['aria-label'] === label))
}
export async function selectOption(view, label, text) {
  selectTrigger(view, label).props.onClick()
  await Vue.nextTick()
  const option = view.find('li').find(el => el.props.role === 'option' && (el.props['data-label'] === text || view.text(el).replace('✓', '').trim() === text))
  if (!option) throw new Error(`Missing option: ${text}`)
  option.props.onClick({ stopPropagation() {} })
  await Vue.nextTick()
}
