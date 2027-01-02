<template>
  <span class="member-circle" :class="{ 'is-selected': selected, 'is-amount': amount && !selected }" :aria-hidden="decorative ? 'true' : undefined">
    <span v-if="amount && !selected">{{ amount }}</span>
    <span v-else>{{ initial }}</span>
    <span v-if="selected" class="member-check" aria-hidden="true">✓</span>
  </span>
</template>
<script setup>
import { computed } from 'vue'
const props = defineProps({ name: { type: String, default: '' }, selected: Boolean, amount: [String, Number], decorative: { type: Boolean, default: true } })
const initial = computed(() => firstGrapheme(props.name))
// 用完整字素取首字，避免 emoji 被 charAt 切成半個字元（PR #22）。
function firstGrapheme(name) {
  const text = (name || '?').trim() || '?'
  const first = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)][0]?.segment
    : Array.from(text)[0]
  return (first || '?').toUpperCase()
}
</script>
