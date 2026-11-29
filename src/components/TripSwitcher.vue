<template>
  <div class="relative z-10 flex flex-wrap gap-2 items-center px-4 py-2 text-xs text-white border-b border-white/10 bg-slate-900/50">
    <label for="cloud-trip">{{ t('myTrips') }}</label>
    <select id="cloud-trip" :value="activeId" :disabled="busy" @change="$emit('select', $event.target.value)" class="min-w-0 max-w-40 bg-slate-800 rounded border border-white/20 p-2">
      <option value="" disabled>{{ t('localOnly') }}</option>
      <option v-for="trip in trips" :key="trip.id" :value="trip.id">{{ trip.name || t('untitled') }}</option>
    </select>
    <button :disabled="busy" @click="$emit('new')" class="rounded border border-white/20 px-2 py-2">{{ t('newTrip') }}</button>
    <input v-if="activeId" :key="activeId" :value="name" :disabled="busy" :aria-label="t('tripName')" :placeholder="t('tripName')" class="w-32 bg-transparent border-b border-white/30 px-1 py-2" @change="$emit('rename', $event.target.value)" />
    <span role="status" :class="status === 'error' ? 'text-amber-200' : 'text-blue-200'">{{ t(statusKeys[status] || 'syncLocal') }}</span>
    <button v-if="status === 'error'" @click="$emit('retry')" class="underline">{{ t('retrySync') }}</button>
    <span v-if="error" role="alert" class="w-full text-amber-200 break-words">{{ t('syncErrorDetail') }} ({{ error }})</span>
  </div>
</template>
<script setup>
defineProps({ trips: Array, activeId: String, name: String, status: String, busy: Boolean, error: String, t: Function })
defineEmits(['select', 'new', 'rename', 'retry'])
const statusKeys = { local: 'syncLocal', loading: 'cloudLoading', syncing: 'syncing', synced: 'synced', error: 'syncError' }
</script>
