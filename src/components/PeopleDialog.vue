<template>
  <div v-if="open" class="dialog-overlay z-50" @keydown.esc.stop="onEsc">
    <section ref="panel" role="dialog" aria-modal="true" :aria-label="t('accountMembers')" tabindex="-1" class="dialog-panel flex max-h-[85vh] flex-col overflow-hidden p-6" @keydown.tab="trapFocus">
      <div class="mb-4 flex shrink-0 items-center justify-between gap-3">
        <h2 class="min-w-0 break-words text-lg font-semibold text-ink">{{ t('accountMembers') }}</h2>
        <button type="button" class="dialog-close" :aria-label="t('close')" @click="close">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <div class="dialog-scroll">
        <div v-for="person in people" :key="person.uid" class="people-row">
          <img v-if="person.photoURL" :src="person.photoURL" alt="" referrerpolicy="no-referrer" class="member-circle object-cover" />
          <MemberCircle v-else :name="person.displayName || person.uid" />
          <div class="people-main">
            <p class="break-words text-ink">{{ person.displayName || person.uid }}</p>
            <p v-if="!(role === 'owner' && person.role !== 'owner')" class="text-xs text-mute">{{ t(person.role) }}</p>
          </div>
          <div v-if="role === 'owner' && person.role !== 'owner'" class="people-actions">
            <AppSelect :model-value="person.role" :disabled="busy" :aria-label="t('changeRole')" :options="['editor', 'viewer'].map(value => ({ value, label: t(value) }))" @update:model-value="changeRole(person.uid, $event)" />
            <button class="btn btn-text" :disabled="busy" @click="removing = person">{{ t('removeAccount') }}</button>
          </div>
        </div>
        <p v-if="error && !removing" role="alert" class="my-4 text-danger">{{ error }}</p>
        <div class="mt-5 flex flex-wrap gap-3">
          <button v-if="role !== 'owner'" class="btn btn-danger" :disabled="busy" @click="removing = { uid: user.uid, displayName: name }">{{ t('leaveTrip') }}</button>
          <button class="btn btn-secondary" @click="close">{{ t('close') }}</button>
        </div>
      </div>
    </section>
    <ConfirmDialog :open="!!removing" :title="t(role === 'owner' ? 'removeAccount' : 'leaveTrip')" :message="removing?.displayName || removing?.uid" :confirm-label="t(role === 'owner' ? 'removeAccount' : 'leaveTrip')" :busy="busy" :error="removing ? error : ''" :t="t" @cancel="cancelRemove" @confirm="remove" />
  </div>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import MemberCircle from './MemberCircle.vue'
import { nextTick, onUnmounted, ref, watch } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { isComposeKey, restoreDialogFocus, trapDialogFocus } from './dialogFocus'
const props = defineProps({ open: Boolean, tripId: String, name: String, people: Array, role: String, user: Object, store: Object, t: Function })
const emit = defineEmits(['close', 'leave'])
const removing = ref(null), busy = ref(false), error = ref(''), panel = ref(null)
let previousFocus, previousOverflow, locked = false, generation = 0
watch(() => [props.open, props.tripId], () => { generation++; removing.value = null; error.value = ''; busy.value = false })
async function changeRole(uid, role) {
  const token = generation
  busy.value = true; error.value = ''
  try { await props.store.setRole(props.tripId, uid, role) } catch (cause) { if (token === generation) error.value = cause.code || cause.message }
  finally { if (token === generation) busy.value = false }
}
async function remove() {
  if (busy.value) return
  if (props.role !== 'owner') { removing.value = null; emit('leave'); emit('close'); return }
  const token = generation
  busy.value = true; error.value = ''
  try { await props.store.removeMember(props.tripId, removing.value.uid); if (token === generation) removing.value = null }
  catch (cause) { if (token === generation) error.value = cause.code || cause.message }
  finally { if (token === generation) busy.value = false }
}
function cancelRemove() { if (!busy.value) removing.value = null }
function close() { if (!busy.value && !removing.value) emit('close') }
function onEsc(event) {
  if (isComposeKey(event)) return
  if (removing.value) { cancelRemove(); return }
  close()
}
function trapFocus(event) { trapDialogFocus(event, panel.value) }
function release() {
  if (!locked) return
  if (globalThis.document?.body && previousOverflow !== undefined) document.body.style.overflow = previousOverflow
  locked = false
  previousFocus?.focus?.()
}
watch(busy, () => {
  nextTick(() => { if (!removing.value) restoreDialogFocus(panel.value) })
})
watch(() => props.open, open => {
  if (!open) { release(); return }
  previousFocus = globalThis.document?.activeElement
  if (globalThis.document?.body) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  locked = true
  nextTick(() => panel.value?.focus?.())
}, { immediate: true })
onUnmounted(() => { generation++; release() })
</script>
