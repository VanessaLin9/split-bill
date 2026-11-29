<template>
  <div v-if="open" class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
    <section role="dialog" aria-modal="true" :aria-label="t('accountMembers')" class="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/20 p-6 text-white">
      <h2 class="text-lg font-semibold mb-4">{{ t('accountMembers') }}</h2>
      <div v-for="person in people" :key="person.uid" class="flex flex-wrap items-center gap-3 py-3 border-b border-white/10">
        <img v-if="person.photoURL" :src="person.photoURL" alt="" referrerpolicy="no-referrer" class="w-8 h-8 rounded-full" />
        <span class="flex-1 min-w-0 break-words">{{ person.displayName || person.uid }}</span>
        <template v-if="role === 'owner' && person.role !== 'owner'">
          <select :value="person.role" :disabled="busy" :aria-label="t('changeRole')" class="bg-slate-800 rounded p-2" @change="changeRole(person.uid, $event.target.value)">
            <option value="editor">{{ t('editor') }}</option><option value="viewer">{{ t('viewer') }}</option>
          </select>
          <button :disabled="busy" @click="removing = person">{{ t('removeAccount') }}</button>
        </template>
        <span v-else class="text-xs text-blue-100">{{ t(person.role) }}</span>
      </div>
      <p v-if="error" role="alert" class="my-4 text-amber-200">{{ error }}</p>
      <div class="flex gap-4 mt-5">
        <button v-if="role !== 'owner'" :disabled="busy" @click="removing = { uid: user.uid, displayName: name }">{{ t('leaveTrip') }}</button>
        <button @click="$emit('close')">{{ t('close') }}</button>
      </div>
    </section>
    <ConfirmDialog :open="!!removing" :title="t(role === 'owner' ? 'removeAccount' : 'leaveTrip')" :message="removing?.displayName || removing?.uid" :busy="busy" :t="t" @cancel="removing = null" @confirm="remove" />
  </div>
</template>
<script setup>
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
