<template>
  <span class="member-circle" :class="circleClass" :aria-hidden="decorative ? 'true' : undefined">
    <span v-if="amountText" class="member-amount">
      <template v-for="(part, index) in amountParts" :key="index">{{ part }}<wbr v-if="index < amountParts.length - 1"></template>
    </span>
    <span v-else>{{ initial }}</span>
    <span v-if="selected && !amountText" class="member-check" aria-hidden="true">✓</span>
  </span>
</template>
<script setup>
import { computed } from 'vue'
const props = defineProps({ name: { type: String, default: '' }, selected: Boolean, amount: [String, Number], decorative: { type: Boolean, default: true } })
const initial = computed(() => firstGrapheme(props.name))
const amountText = computed(() => props.amount == null || props.amount === '' ? '' : String(props.amount))
// 只在逗號後插入換行點，畫面可折行但 textContent 仍是完整金額（PR #23）。
const amountParts = computed(() => amountText.value.split(/(?<=,)/).filter(Boolean))
const circleClass = computed(() => {
  const text = amountText.value
  if (!text) return { 'is-selected': props.selected }
  const length = text.length
  return {
    'is-selected': props.selected,
    'is-amount': true,
    'is-amount-short': length <= 5,
    'is-amount-mid': length === 6,
    'is-amount-long': length === 7 || length === 8,
    'is-amount-tiny': length >= 9,
  }
})
// 用完整字素取首字，避免 emoji 被 charAt 切成半個字元（PR #22）。
function firstGrapheme(name) {
  const text = (name || '?').trim() || '?'
  const first = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)][0]?.segment
    : Array.from(text)[0]
  return (first || '?').toUpperCase()
}
</script>
