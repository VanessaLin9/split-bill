<template>
  <div :role="multiple ? 'group' : 'radiogroup'" :aria-label="label" class="member-pick">
    <button
      v-for="(member, index) in members"
      :key="member.id"
      type="button"
      class="member-pick-item"
      :role="multiple ? 'checkbox' : 'radio'"
      :aria-checked="isOn(member.id) ? 'true' : 'false'"
      :aria-label="member.name"
      :title="member.name"
      :disabled="disabled"
      :tabindex="tabIndex(index, member.id)"
      @click="choose(member.id)"
      @keydown="onKey($event, index, member.id)"
    >
      <MemberCircle :name="member.name" :selected="isOn(member.id)" />
      <span class="member-pick-name">{{ member.name }}</span>
    </button>
  </div>
</template>
<script setup>
import MemberCircle from './MemberCircle.vue'
const props = defineProps({
  members: { type: Array, default: () => [] },
  modelValue: { type: [String, Array], default: '' },
  multiple: Boolean, disabled: Boolean, label: String,
})
const emit = defineEmits(['update:modelValue', 'toggle'])
const isOn = id => props.multiple ? (props.modelValue || []).includes(id) : props.modelValue === id
function tabIndex(index, id) {
  if (props.multiple) return 0
  // 付款人已不在名單時，第一個選項仍要能用鍵盤進入（重新設計 3/4）。
  const selected = props.members.some(member => member.id === props.modelValue)
  if (selected) return isOn(id) ? 0 : -1
  return index === 0 ? 0 : -1
}
function choose(id) {
  if (props.disabled) return
  if (props.multiple) emit('toggle', id)
  else emit('update:modelValue', id)
}
function onKey(event, index, id) {
  if (props.disabled || event.isComposing || event.keyCode === 229) return
  if (event.key === ' ' || event.key === 'Enter') {
    event.preventDefault()
    choose(id)
    return
  }
  if (props.multiple || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const last = props.members.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
    : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? Math.min(last, index + 1)
    : Math.max(0, index - 1)
  const member = props.members[next]
  if (!member) return
  emit('update:modelValue', member.id)
  event.currentTarget?.parentElement?.querySelectorAll?.('button')?.[next]?.focus?.()
}
</script>
