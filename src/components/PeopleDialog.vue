<template>
  <div v-if="open" class="dialog-overlay z-50" @keydown.esc.stop="$emit('close')">
    <section role="dialog" aria-modal="true" :aria-label="t('accountMembers')" class="dialog-panel max-h-[85vh] overflow-y-auto p-6">
      <div class="mb-4 flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold text-ink">{{ t('accountMembers') }}</h2>
        <button type="button" class="dialog-close" :aria-label="t('close')" @click="$emit('close')">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <div v-for="person in people" :key="person.uid" class="flex flex-wrap items-center gap-3 py-3 border-b border-line">
        <img v-if="person.photoURL" :src="person.photoURL" alt="" referrerpolicy="no-referrer" class="w-8 h-8 rounded-full" />
        <span class="flex-1 min-w-0 break-words text-ink">{{ person.displayName || person.uid }}</span>
        <template v-if="role === 'owner' && person.role !== 'owner'">
          <AppSelect :model-value="person.role" :disabled="busy" :aria-label="t('changeRole')" :options="['editor', 'viewer'].map(value => ({ value, label: t(value) }))" @update:model-value="changeRole(person.uid, $event)" />
          <button class="btn btn-text" :disabled="busy" @click="removing = person">{{ t('removeAccount') }}</button>
        </template>
        <span v-else class="text-xs text-mute">{{ t(person.role) }}</span>
      </div>
      <p v-if="error" role="alert" class="my-4 text-danger">{{ error }}</p>
      <div class="flex gap-4 mt-5">
        <button v-if="role !== 'owner'" class="btn btn-danger" :disabled="busy" @click="removing = { uid: user.uid, displayName: name }">{{ t('leaveTrip') }}</button>
        <button class="btn btn-secondary" @click="$emit('close')">{{ t('close') }}</button>
      </div>
    </section>
    <ConfirmDialog :open="!!removing" :title="t(role === 'owner' ? 'removeAccount' : 'leaveTrip')" :message="removing?.displayName || removing?.uid" :busy="busy" :t="t" @cancel="removing = null" @confirm="remove" />
  </div>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { ref, watch } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
const props = defineProps({ open: Boolean, tripId: String, name: String, people: Array, role: String, user: Object, store: Object, t: Function })
const emit = defineEmits(['close', 'leave'])
const removing = ref(null), busy = ref(false), error = ref('')
watch(() => [props.open, props.tripId], () => { removing.value = null; error.value = '' })
async function changeRole(uid, role) {
  busy.value = true; error.value = ''
  try { await props.store.setRole(props.tripId, uid, role) } catch (cause) { error.value = cause.code || cause.message }
  finally { busy.value = false }
}
async function remove() {
  if (props.role !== 'owner') { removing.value = null; emit('leave'); emit('close'); return }
  busy.value = true; error.value = ''
  try { await props.store.removeMember(props.tripId, removing.value.uid); removing.value = null }
  catch (cause) { error.value = cause.code || cause.message }
  finally { busy.value = false }
}
</script>
