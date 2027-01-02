<template>
  <button v-bind="$attrs" ref="trigger" :id="triggerId" type="button" :disabled="disabled" :aria-label="ariaLabel"
    role="combobox" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="open ? listId : undefined" :aria-owns="open ? listId : undefined"
    :aria-activedescendant="open && activeIndex >= 0 ? optionId(activeIndex) : undefined"
    class="app-select min-h-12" :class="$attrs.class"
    @click="toggle" @keydown="keydown" @blur="close()">
    <span class="flex min-w-0 items-center gap-2 truncate">
      <MemberCircle v-if="selected?.avatar" :name="selected.avatar" />
      <span class="truncate">{{ selected?.triggerLabel ?? selected?.label ?? placeholder }}</span>
    </span>
    <svg aria-hidden="true" class="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 9 6 6 6-6" /></svg>
  </button>
  <Teleport to="body">
    <ul v-if="open" ref="panel" :id="listId" role="listbox" :aria-label="ariaLabel" :aria-labelledby="ariaLabel ? undefined : triggerId"
      :style="panelStyle" class="app-select-panel z-[100]"
      @pointerdown.prevent>
      <li v-for="(option, index) in options" :id="optionId(index)" :key="index" role="option"
        :data-label="option.matchLabel || option.triggerLabel || option.label"
        :aria-selected="Object.is(option.value, modelValue)" :aria-disabled="!!option.disabled"
        class="app-select-option"
        :class="[option.disabled ? 'is-disabled' : 'cursor-pointer', index === activeIndex ? 'is-active' : '']"
        @pointermove="!option.disabled && (activeIndex = index)" @click.stop="choose(index)">
        <span class="flex min-w-0 items-center gap-2">
          <MemberCircle v-if="option.avatar" :name="option.avatar" :selected="Object.is(option.value, modelValue)" />
          <span class="min-w-0">
            <span class="block break-words">{{ option.label }}</span>
            <span v-if="option.hint" class="app-select-hint">{{ option.hint }}</span>
          </span>
        </span>
        <span v-if="Object.is(option.value, modelValue)" aria-hidden="true">✓</span>
      </li>
    </ul>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import MemberCircle from './MemberCircle.vue'
defineOptions({ inheritAttrs: false })
// 全站下拉維持自訂 listbox：鍵盤開啟／上下選擇／Esc 關閉後焦點回到觸發按鈕（PR #22）。只換外觀，不要改回原生 select。
const props = defineProps({
  modelValue: [String, Number, Boolean], options: { type: Array, default: () => [] },
  disabled: Boolean, placeholder: { type: String, default: '' }, id: String, ariaLabel: String,
})
const emit = defineEmits(['update:modelValue'])
const trigger = ref(null), panel = ref(null), open = ref(false), activeIndex = ref(-1), panelStyle = ref({})
const listId = `app-select-${useId()}`, triggerId = computed(() => props.id || `${listId}-trigger`), optionId = index => `${listId}-${index}`
const selected = computed(() => props.options.find(option => Object.is(option.value, props.modelValue)))
const enabled = computed(() => props.options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0))
function position() {
  const rect = trigger.value?.getBoundingClientRect?.()
  if (!rect) return
  const viewport = window.visualViewport
  const top = viewport?.offsetTop || 0, left = viewport?.offsetLeft || 0
  const height = viewport?.height || window.innerHeight, width = viewport?.width || window.innerWidth
  const below = Math.max(0, top + height - rect.bottom - 12), above = Math.max(0, rect.top - top - 12)
  const desired = Math.min(280, props.options.length * 48 + 10)
  const up = below < desired && above > below, available = up ? above : below
  const panelWidth = Math.min(Math.max(rect.width, 160), width - 24)
  panelStyle.value = { width: `${panelWidth}px`, maxHeight: `${Math.min(280, available)}px`,
    left: `${Math.max(left + 12, Math.min(rect.left, left + width - panelWidth - 12))}px`,
    top: up ? undefined : `${rect.bottom + 4}px`,
    bottom: up ? `${window.innerHeight - rect.top + 4}px` : undefined }
}
function reveal() {
  nextTick(() => panel.value?.querySelector?.(`[id="${optionId(activeIndex.value)}"]`)?.scrollIntoView?.({ block: 'nearest' }))
}
function show(last = false) {
  if (props.disabled || trigger.value?.matches?.(':disabled')) return
  const selectedIndex = props.options.findIndex(option => Object.is(option.value, props.modelValue) && !option.disabled)
  activeIndex.value = selectedIndex >= 0 ? selectedIndex : (last ? enabled.value.at(-1) : enabled.value[0]) ?? -1
  position(); open.value = true; reveal()
}
function close(focus = false) { open.value = false; if (focus) trigger.value?.focus?.() }
function toggle() { if (open.value) close(); else show() }
function choose(index) {
  const option = props.options[index]
  if (props.disabled || trigger.value?.matches?.(':disabled') || !option || option.disabled) return
  emit('update:modelValue', option.value); close(true)
}
function keydown(event) {
  if (props.disabled) return
  if (event.key === 'Tab') { close(); return }
  if (event.key === 'Escape') {
    if (open.value) { event.preventDefault(); event.stopPropagation(); close(true) }
    return
  }
  if (!['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault(); event.stopPropagation()
  if (!open.value) { show(event.key === 'ArrowUp' || event.key === 'End'); return }
  if (event.key === 'Enter' || event.key === ' ') { choose(activeIndex.value); return }
  const choices = enabled.value, current = choices.indexOf(activeIndex.value)
  if (event.key === 'Home') activeIndex.value = choices[0] ?? -1
  else if (event.key === 'End') activeIndex.value = choices.at(-1) ?? -1
  else activeIndex.value = choices[Math.max(0, Math.min(choices.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)))] ?? -1
  reveal()
}
function outside(event) {
  if (!trigger.value?.contains?.(event.target) && !panel.value?.contains?.(event.target)) close()
}
watch(() => props.disabled, disabled => { if (disabled) close() })
watch(() => props.options, () => {
  if (!open.value) return
  if (!enabled.value.includes(activeIndex.value)) activeIndex.value = enabled.value[0] ?? -1
  position(); reveal()
})
onMounted(() => {
  globalThis.document?.addEventListener?.('pointerdown', outside)
  globalThis.window?.addEventListener?.('resize', position)
  globalThis.window?.addEventListener?.('scroll', position, true)
  globalThis.window?.visualViewport?.addEventListener('resize', position)
  globalThis.window?.visualViewport?.addEventListener('scroll', position)
})
onUnmounted(() => {
  globalThis.document?.removeEventListener?.('pointerdown', outside)
  globalThis.window?.removeEventListener?.('resize', position)
  globalThis.window?.removeEventListener?.('scroll', position, true)
  globalThis.window?.visualViewport?.removeEventListener('resize', position)
  globalThis.window?.visualViewport?.removeEventListener('scroll', position)
})
</script>
