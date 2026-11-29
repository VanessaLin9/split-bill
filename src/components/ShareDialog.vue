<template>
  <div v-if="open" class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
    <section role="dialog" aria-modal="true" :aria-label="t('shareTrip')" class="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-slate-900 border border-white/20 p-6 text-white">
      <h2 class="text-lg font-semibold mb-4">{{ t('shareTrip') }} · {{ name || t('untitled') }}</h2>
      <p class="text-xs text-blue-100 mb-4">{{ t('inviteNotice') }}</p>
      <div v-for="role in ['editor', 'viewer']" :key="role" class="mb-4 border border-white/20 rounded-lg p-3 space-y-3">
        <h3>{{ t(role) }}</h3>
        <template v-if="active(role)">
          <input readonly :aria-label="t(role)" :value="link(active(role).token)" class="w-full bg-slate-800 p-2 rounded text-xs" @focus="$event.target.select()" />
          <div class="flex flex-wrap gap-4 text-sm">
            <button :disabled="busy" @click="copy(active(role).token)">{{ t('copyLink') }}</button>
            <button :disabled="busy" @click="revoke(role)">{{ t('revokeLink') }}</button>
            <button :disabled="busy" @click="create(role)">{{ t('regenerateLink') }}</button>
          </div>
        </template>
        <button v-else :disabled="busy" @click="create(role)">{{ t('createLink') }}</button>
      </div>
      <details v-if="invites.some(invite => invite.revoked)" class="text-xs mb-4">
        <summary>{{ t('revokedLinks') }}</summary>
        <p v-for="invite in invites.filter(invite => invite.revoked)" :key="invite.token" class="break-all">{{ t(invite.role) }} · {{ invite.token }}</p>
      </details>
      <p v-if="notice" role="status" class="mb-4 text-blue-100">{{ t(notice) }}</p>
      <p v-if="error" role="alert" class="mb-4 text-amber-200">{{ error }}</p>
      <button @click="$emit('close')">{{ t('close') }}</button>
    </section>
  </div>
</template>
<script setup>
import { ref, watch } from 'vue'
import { buildInviteLink } from '../lib/invite'
const props = defineProps({ open: Boolean, tripId: String, name: String, user: Object, store: Object, t: Function })
defineEmits(['close'])
const invites = ref([]), busy = ref(false), error = ref(''), notice = ref('')
let generation = 0
const active = role => invites.value.find(invite => invite.role === role && !invite.revoked)
const link = token => buildInviteLink(props.tripId, token)
async function run(action) {
  const token = generation
  busy.value = true; error.value = ''; notice.value = ''
  try { await action() } catch (cause) { if (token === generation) error.value = cause.code || cause.message }
  finally { if (token === generation) busy.value = false }
}
async function load() {
  const token = ++generation, id = props.tripId
  invites.value = []
  if (props.open) await run(async () => {
    const rows = await props.store.listInvites(id)
    if (token === generation) invites.value = rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  })
}
watch(() => [props.open, props.tripId], load, { immediate: true })
function create(role) {
  const id = props.tripId, token = generation
  return run(async () => {
    const old = invites.value.filter(invite => invite.role === role && !invite.revoked)
    const invite = await props.store.createInvite(id, role, props.name, props.user, old.map(invite => invite.token))
    if (token !== generation) return
    old.forEach(invite => { invite.revoked = true }); invites.value.unshift(invite)
  })
}
function revoke(role) {
  const old = invites.value.filter(invite => invite.role === role && !invite.revoked), id = props.tripId
  return run(async () => {
    await Promise.all(old.map(invite => props.store.revokeInvite(id, invite.token)))
    old.forEach(invite => { invite.revoked = true })
  })
}
async function copy(token) {
  await run(async () => {
    const text = link(token)
    try { await navigator.clipboard.writeText(text) }
    catch {
      const input = document.createElement('textarea')
      input.value = text; input.style.position = 'fixed'; input.style.opacity = '0'; document.body.append(input); input.select()
      try { if (!document.execCommand('copy')) throw new Error(props.t('copyManual')) } finally { input.remove() }
    }
    notice.value = 'copied'
  })
}
</script>
