<template>
  <section class="entry-card card" :aria-label="label || title">
    <div class="entry-card-head">
      <slot name="head">
        <h1 v-if="title" class="entry-card-title break-words">{{ title }}</h1>
        <p v-if="description" class="entry-card-desc" :role="descriptionRole">{{ description }}</p>
      </slot>
      <slot name="intro" />
    </div>
    <template v-if="showBody">
      <div class="mobile-ticket-cut" aria-hidden="true"></div>
      <div class="entry-card-body">
        <slot />
      </div>
    </template>
  </section>
</template>
<script setup>
import { Comment, computed, useSlots } from 'vue'
const props = defineProps({ title: String, description: String, descriptionRole: { type: String, default: undefined }, label: String, filled: { type: Boolean, default: undefined } })
const slots = useSlots()
const showBody = computed(() => props.filled ?? slotHasContent(slots.default))
function slotHasContent(slot) {
  return (slot?.() || []).some(isRealNode)
}
function isRealNode(node) {
  if (!node || node.type === Comment) return false
  if (typeof node.children === 'string') return node.children.trim().length > 0
  if (Array.isArray(node.children)) return node.children.some(isRealNode)
  return true
}
</script>
