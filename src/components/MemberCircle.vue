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
const initial = computed(() => (props.name || '?').trim().charAt(0).toUpperCase() || '?')
</script>
