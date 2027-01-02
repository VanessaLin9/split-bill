<template>
  <div class="ticket">
    <div class="ticket-main min-w-0">
      <div class="ticket-title break-words">{{ title }}</div>
      <div v-if="subtitle" class="ticket-sub break-words">{{ subtitle }}</div>
    </div>
    <div class="ticket-perf" aria-hidden="true"></div>
    <div class="ticket-amount shrink-0">{{ amount }}</div>
  </div>
</template>
<script setup>
defineProps({ title: String, subtitle: String, amount: String })
</script>
