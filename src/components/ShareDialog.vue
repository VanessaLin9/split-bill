<template>
  <div v-if="open && canShare" class="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3" @click.self="$emit('close')" @keydown.esc.stop="$emit('close')">
    <section ref="panel" role="dialog" aria-modal="true" :aria-label="t('shareTrip')" tabindex="-1" class="share-panel w-full min-w-0 max-w-lg overflow-y-auto rounded-2xl bg-slate-900 border border-white/20 p-4 text-white shadow-xl" @keydown.tab="trapFocus($event, panel)">
      <div class="flex items-start justify-between gap-3 mb-4">
        <h2 class="min-w-0 break-words text-lg font-semibold">{{ t('shareTrip') }} · {{ name || t('untitled') }}</h2>
        <button class="min-h-11 shrink-0 rounded-lg border border-white/20 px-3 hover:bg-white/10" @click="$emit('close')">{{ t('close') }}</button>
      </div>
      <p class="text-sm leading-relaxed text-blue-100 mb-3">{{ t('inviteNotice') }}</p>
      <p class="text-xs leading-relaxed text-white/60 mb-4">{{ t(role === 'editor' ? 'editorInviteScope' : 'ownerInviteScope') }}</p>
      <label class="flex flex-wrap items-center gap-3 text-sm mb-4">
        {{ t('inviteExpiry') }}
        <AppSelect v-model="expiresInDays" @update:model-value="expiryChanged = true" :aria-label="t('inviteExpiry')" :disabled="busy && !loading" :options="[...[1, 7, 30].map(days => ({ value: days, label: days === 1 ? t('expiryDay') : t('expiryDays').replace('{days}', days) })), { value: null, label: t('noExpiry') }]" />
      </label>
      <div v-for="role in ['editor', 'viewer']" :key="role" class="mb-4 border border-l-4 rounded-xl p-3 space-y-3" :class="role === 'editor' ? 'border-blue-300/40 bg-blue-300/5' : 'border-slate-400/40 bg-white/5'">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <h3 class="flex items-center gap-2 font-semibold"><span aria-hidden="true" :class="role === 'editor' ? 'text-blue-200' : 'text-slate-300'">{{ role === 'editor' ? '✎' : '◉' }}</span>{{ t(role) }}</h3>
            <p class="mt-1 text-xs text-white/70">{{ t(role === 'editor' ? 'editorRoleHint' : 'viewerRoleHint') }}</p>
          </div>
          <button v-if="!active(role).length" :disabled="busy" class="min-h-11 ml-auto rounded-lg bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-50" @click="create(role)">{{ t('createLink') }}</button>
        </div>
        <div v-for="invite in active(role)" :key="invite.token" class="space-y-2 border-t border-white/10 pt-3" :class="isExpired(invite) ? 'text-white/40' : ''">
          <p v-if="invite.createdBy && invite.createdBy !== user?.uid" class="text-xs text-blue-100">{{ t('createdBy') }}: {{ creator(invite.createdBy) }}</p>
          <input readonly :aria-label="t(role)" :value="link(invite.token)" class="min-h-11 w-full min-w-0 bg-slate-800 border border-white/10 px-3 rounded-lg text-xs" @focus="$event.target.select()" />
          <p class="text-xs" :class="isExpired(invite) ? 'text-white/40' : 'text-white/60'">{{ expiryLabel(invite) }}</p>
          <button v-if="!isExpired(invite)" :disabled="busy" class="min-h-11 w-full rounded-lg bg-white px-4 text-sm font-semibold text-slate-900 hover:bg-slate-200 disabled:opacity-50" @click="copy(invite.token)">{{ t(copiedToken === invite.token ? 'copiedInline' : 'copyLink') }}</button>
          <template v-if="canManage(invite)">
            <div class="flex flex-wrap gap-2 text-sm">
              <button :disabled="busy" class="min-h-11 rounded-lg border border-red-300/30 px-3 text-red-200 hover:bg-red-300/10 disabled:opacity-50" @click="requestConfirmation('revoke', invite)">{{ t('revokeLink') }}</button>
              <button :disabled="busy" class="min-h-11 rounded-lg border border-white/20 px-3 text-white/80 hover:bg-white/10 disabled:opacity-50" @click="requestConfirmation('regenerate', invite)">{{ t('regenerateLink') }}</button>
            </div>
            <p class="text-xs leading-relaxed text-white/60">{{ t('revokeLinkHint') }}</p>
          </template>
        </div>
      </div>
      <details v-if="visibleInvites.some(invite => invite.revoked)" class="text-xs text-white/60 mb-4">
        <summary class="min-h-11 cursor-pointer py-3">{{ t('revokedLinks') }}</summary>
        <p v-for="invite in visibleInvites.filter(invite => invite.revoked)" :key="invite.token" class="break-all py-1">{{ t(invite.role) }} · {{ invite.token }}<span v-if="invite.createdBy && invite.createdBy !== user?.uid"> · {{ t('createdBy') }}: {{ creator(invite.createdBy) }}</span></p>
      </details>
      <p v-if="error" role="alert" class="mb-4 text-amber-200">{{ error }}</p>
    </section>
    <div v-if="confirmation" ref="confirmPanel" @click="dismissConfirmation" @keydown="confirmationKeydown">
      <ConfirmDialog :open="true" :title="t(confirmation.type === 'revoke' ? 'revokeLink' : 'regenerateLink')" :message="t(confirmation.type === 'revoke' ? 'revokeLinkConfirm' : 'regenerateLinkConfirm')" :busy="busy" :t="t" @cancel="confirmation = null" @confirm="confirmAction" />
    </div>
  </div>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { buildInviteLink, inferInviteExpiryDays } from '../lib/invite'
const props = defineProps({ open: Boolean, tripId: String, name: String, user: Object, role: { type: String, default: 'owner' }, people: { type: Array, default: () => [] }, store: Object, t: Function })
defineEmits(['close'])
const expiresInDays = ref(7), expiryChanged = ref(false), currentTime = ref(Date.now())
let expiryTimer
watch(() => props.open, open => {
  clearInterval(expiryTimer)
  currentTime.value = Date.now()
  if (open) expiryTimer = setInterval(() => { currentTime.value = Date.now() }, 1000)
}, { immediate: true })
onUnmounted(() => clearInterval(expiryTimer))
const invites = ref([]), busy = ref(false), loading = ref(false), error = ref('')
const panel = ref(null), confirmPanel = ref(null), confirmation = ref(null), copiedToken = ref(null)
let copiedTimer, previousFocus, previousOverflow, confirmationFocus, scrollLocked = false
let generation = 0
const canShare = computed(() => ['owner', 'editor'].includes(props.role))
const canManage = invite => props.role === 'owner' || (props.role === 'editor' && invite.createdBy === props.user?.uid)
const visibleInvites = computed(() => invites.value.filter(canManage))
const active = role => visibleInvites.value.filter(invite => invite.role === role && !invite.revoked)
const isExpired = invite => invite.expired || (invite.expiresAt != null && invite.expiresAt <= currentTime.value)
const expiryLabel = invite => {
  if (isExpired(invite)) return props.t('inviteExpired')
  if (invite.expiresAt == null) return props.t('noExpiry')
  const date = new Date(invite.expiresAt), pad = value => String(value).padStart(2, '0')
  const formatted = `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  return props.t('expiresAt').replace('{date}', formatted)
}
const creator = uid => props.people.find(person => person.uid === uid)?.displayName || uid
const link = token => buildInviteLink(props.tripId, token)
async function run(action) {
  const token = generation
  busy.value = true; error.value = ''
  try { await action() } catch (cause) { if (token === generation) error.value = cause.code || cause.message }
  finally { if (token === generation) busy.value = false }
}
async function load() {
  const token = ++generation, id = props.tripId
  invites.value = []; confirmation.value = null; resetCopied()
  loading.value = props.open && canShare.value
  if (props.open && canShare.value) await run(async () => {
    const rows = await props.store.listInvites(id, props.user, props.role)
    if (token !== generation) return
    invites.value = rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    if (!expiryChanged.value) {
      const days = visibleInvites.value.filter(invite => !invite.revoked && !isExpired(invite))
        .map(inferInviteExpiryDays).find(days => days !== undefined)
      expiresInDays.value = days === undefined ? 7 : days
    }
  })
  if (token === generation) loading.value = false
}
watch(() => [props.open, props.tripId, props.role, props.user?.uid], load, { immediate: true })
function create(role) {
  if (!canShare.value) return
  const id = props.tripId, token = generation
  return run(async () => {
    const old = active(role).filter(canManage)
    const invite = await props.store.createInvite(id, role, props.name, props.user, old.map(invite => invite.token), expiresInDays.value)
    if (token !== generation) return
    old.forEach(invite => { invite.revoked = true }); invites.value.unshift(invite)
  })
}
function revoke(invite) {
  if (!canManage(invite)) return
  const id = props.tripId, token = generation
  return run(async () => {
    await props.store.revokeInvite(id, invite.token)
    if (token === generation) invite.revoked = true
  })
}
async function copy(token) {
  const copyGeneration = generation
  const invite = invites.value.find(invite => invite.token === token)
  if (!invite || invite.revoked || isExpired(invite)) return
  await run(async () => {
    const text = link(token)
    try { await navigator.clipboard.writeText(text) }
    catch {
      const previousCopyFocus = document.activeElement
      const input = document.createElement('textarea')
      input.value = text; input.style.position = 'fixed'; input.style.opacity = '0'; document.body.append(input); input.select()
      try { if (!document.execCommand('copy')) throw new Error(props.t('copyManual')) }
      finally { input.remove(); previousCopyFocus?.focus?.() }
    }
    if (copyGeneration !== generation) return
    resetCopied()
    copiedToken.value = token
    copiedTimer = setTimeout(() => { copiedToken.value = null }, 2000)
  })
}
function resetCopied() {
  clearTimeout(copiedTimer)
  copiedToken.value = null
}
function requestConfirmation(type, invite) {
  if (busy.value || !canManage(invite)) return
  confirmation.value = { type, invite }
}
function confirmAction() {
  const action = confirmation.value
  if (!action || busy.value) return
  confirmation.value = null
  return action.type === 'revoke' ? revoke(action.invite) : create(action.invite.role)
}
function dismissConfirmation(event) {
  if (event.target === event.currentTarget.firstElementChild) confirmation.value = null
}
function confirmationKeydown(event) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    confirmation.value = null
  } else if (event.key === 'Tab') trapFocus(event, confirmPanel.value)
}
watch(confirmation, value => {
  if (value) {
    confirmationFocus = globalThis.document?.activeElement
    nextTick(() => confirmPanel.value?.querySelector?.('button')?.focus())
  } else nextTick(() => {
    if (!panel.value) return
    const target = confirmationFocus?.isConnected !== false && !confirmationFocus?.disabled ? confirmationFocus : panel.value
    target?.focus?.()
  })
})
function releaseFocus() {
  if (!scrollLocked) return
  if (globalThis.document?.body) document.body.style.overflow = previousOverflow
  scrollLocked = false
  previousFocus?.focus?.()
}
watch(() => props.open && canShare.value, open => {
  if (!open) { releaseFocus(); return }
  previousFocus = globalThis.document?.activeElement
  if (globalThis.document?.body) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  scrollLocked = true
  nextTick(() => panel.value?.focus?.())
}, { immediate: true })
onUnmounted(() => { generation++; resetCopied(); releaseFocus() })
function trapFocus(event, container) {
  const controls = container.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, [href]')
  if (!controls.length) { event.preventDefault(); return }
  const first = controls[0], last = controls[controls.length - 1]
  if (event.shiftKey && [first, container].includes(document.activeElement)) {
    event.preventDefault(); last.focus()
  } else if (!event.shiftKey && [last, container].includes(document.activeElement)) {
    event.preventDefault(); first.focus()
  }
}
</script>
<style scoped>
.share-panel { max-height: calc(100vh - 2rem); max-height: calc(100dvh - 2rem); padding-bottom: max(1rem, env(safe-area-inset-bottom)); }
</style>
