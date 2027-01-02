<template>
  <div class="relative z-10 flex flex-wrap gap-2 items-center px-4 py-2 text-xs text-ink border-b border-line bg-card">
    <label for="cloud-trip">{{ t('myTrips') }}</label>
    <AppSelect id="cloud-trip" :model-value="activeId" :disabled="busy" @update:model-value="$emit('select', $event)" :placeholder="t('localOnly')" :options="trips.map(trip => ({ value: trip.id, label: trip.name || t('untitled') }))" class="max-w-40" />
    <button :disabled="busy || !!quotaMessage" @click="$emit('new')" class="rounded border border-line px-2 py-2">{{ t('newTrip') }}</button>
    <input v-if="activeId" :key="activeId" :value="draft" @input="draft = $event.target.value" @focus="editing = true" @blur="finishEditing" :disabled="busy || readOnly || role === 'viewer'" :aria-label="t('tripName')" :placeholder="t('tripName')" class="w-32 bg-transparent border-b border-line px-1 py-2" @change="$emit('rename', draft)" />
    <span v-if="activeId" class="rounded bg-soft px-2 py-1">{{ t(role) }}</span>
    <button v-if="activeId && (role === 'owner' || role === 'editor')" :disabled="busy" @click="$emit('share')">{{ t('shareTrip') }}</button>
    <button v-if="activeId" :disabled="busy" @click="$emit('people')">{{ t('accountMembers') }}</button>
    <button v-if="activeId && role === 'owner'" :disabled="busy" @click="$emit('delete')">{{ t('deleteTrip') }}</button>
    <button :disabled="busy" @click="$emit('upload')">{{ t('uploadLocal') }}</button>
    <p v-if="quotaMessage" role="status" class="w-full text-danger">{{ quotaMessage }}</p>
    <span role="status" :class="status === 'error' ? 'text-danger' : 'text-mute'">{{ t(statusKeys[status] || 'syncLocal') }}</span>
    <button v-if="status === 'error'" @click="$emit('retry')" class="underline">{{ t('retrySync') }}</button>
    <span v-if="error" role="alert" class="w-full text-danger break-words">{{ t('syncErrorDetail') }} ({{ error }})</span>
  </div>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { nextTick, ref, watch } from 'vue'
const props = defineProps({ quotaMessage: String, readOnly: Boolean, role: String, trips: Array, activeId: String, name: String, status: String, busy: Boolean, error: String, t: Function })
defineEmits(['select', 'new', 'rename', 'retry', 'share', 'people', 'delete', 'upload'])
const draft = ref(props.name || ''), editing = ref(false)
watch(() => props.name, value => { if (!editing.value) draft.value = value || '' })
watch(() => props.activeId, () => { editing.value = false; draft.value = props.name || '' })
function finishEditing() {
  editing.value = false
  nextTick(() => { draft.value = props.name || '' })
}
const statusKeys = { offline: 'offline', local: 'syncLocal', loading: 'cloudLoading', syncing: 'syncing', synced: 'synced', error: 'syncError' }
</script>
