<template>
  <div v-if="open && canShare" class="dialog-overlay z-50" @click.self="close" @keydown.esc.stop="onEsc">
    <section ref="panel" role="dialog" aria-modal="true" :aria-label="t('shareTrip')" tabindex="-1" class="share-panel dialog-panel flex flex-col overflow-hidden" @keydown.tab="trapFocus($event, panel)">
      <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
        <h2 class="min-w-0 break-words text-lg font-semibold text-ink">{{ t('shareTrip') }}</h2>
        <button type="button" class="dialog-close" :aria-label="t('close')" @click="close">
          <span aria-hidden="true">×</span>
          <span class="sr-only">{{ t('close') }}</span>
        </button>
      </div>
      <div class="dialog-scroll">
        <div class="share-roles mb-4" role="radiogroup" :aria-label="t('shareTrip')" @keydown="onRoleKey">
          <button v-for="role in ['editor', 'viewer']" :key="role" :ref="el => bindRole(role, el)" type="button" class="share-role" role="radio"
            :aria-checked="selectedRole === role" :tabindex="selectedRole === role ? 0 : -1" :disabled="busy && !loading"
            @click="selectedRole = role">
            <span>{{ t(role) }}</span>
            <span class="share-role-hint">{{ t(role === 'editor' ? 'editorRoleHint' : 'viewerRoleHint') }}</span>
          </button>
        </div>
        <label class="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          {{ t('inviteExpiry') }}
          <AppSelect v-model="expiresInDays" @update:model-value="expiryChanged = true" :aria-label="t('inviteExpiry')" :disabled="busy && !loading" :options="[...[1, 7, 30].map(days => ({ value: days, label: days === 1 ? t('expiryDay') : t('expiryDays').replace('{days}', days) })), { value: null, label: t('noExpiry') }]" />
        </label>
        <button type="button" class="btn btn-primary mb-4 w-full" :disabled="busy || loading" @click="primaryAction">{{ primaryLabel }}</button>
        <div v-if="manualLink" class="mb-4 space-y-2">
          <p role="alert" class="text-sm text-danger">{{ t('copyManual') }}</p>
          <input readonly :aria-label="t('copyLink')" :value="manualLink" class="field-soft text-xs" @focus="$event.target.select()" />
        </div>
        <div class="mobile-ticket-cut" aria-hidden="true"></div>
        <div v-for="invite in listedInvites" :key="invite.token" class="share-link-row" :class="isExpired(invite) ? 'text-mute' : 'text-ink'">
          <div class="share-link-text">
            <p class="font-semibold break-words">{{ t(invite.role) }}</p>
            <p v-if="invite.createdBy" class="text-xs text-mute break-words">{{ t('createdBy') }}: {{ creator(invite.createdBy) }}</p>
            <p class="text-xs text-mute">{{ expiryLabel(invite) }}</p>
          </div>
          <div class="share-link-actions">
            <button v-if="!isExpired(invite)" type="button" :disabled="busy" class="btn btn-text text-sm" @click="copy(invite.token)">{{ t(copiedToken === invite.token ? 'copiedInline' : 'copyLink') }}</button>
            <template v-if="canManage(invite)">
              <button type="button" :disabled="busy" class="btn btn-text text-sm" @click="requestConfirmation('regenerate', invite)">{{ t('regenerateLink') }}</button>
              <button type="button" :disabled="busy" class="btn btn-text text-sm text-danger" @click="requestConfirmation('revoke', invite)">{{ t('revokeLink') }}</button>
            </template>
          </div>
        </div>
        <p v-if="listedInvites.some(canManage)" class="mt-1 mb-3 text-xs leading-relaxed text-mute">{{ t('revokeLinkHint') }}</p>
        <details v-if="visibleInvites.some(invite => invite.revoked)" class="text-xs text-mute mb-4">
          <summary class="min-h-11 cursor-pointer py-3">{{ t('revokedLinks') }}</summary>
          <p v-for="invite in visibleInvites.filter(invite => invite.revoked)" :key="invite.token" class="break-all py-1">{{ t(invite.role) }} · {{ invite.token }}<span v-if="invite.createdBy && invite.createdBy !== user?.uid"> · {{ t('createdBy') }}: {{ creator(invite.createdBy) }}</span></p>
        </details>
        <p class="text-sm leading-relaxed text-mute mb-3">{{ t('inviteNotice') }}</p>
        <p class="text-xs leading-relaxed text-mute mb-4">{{ t(role === 'editor' ? 'editorInviteScope' : 'ownerInviteScope') }}</p>
        <p v-if="error" role="alert" class="mb-4 text-danger">{{ error }}</p>
      </div>
    </section>
    <div v-if="confirmation" ref="confirmPanel" @click="dismissConfirmation" @keydown="confirmationKeydown">
      <ConfirmDialog :open="true" :title="t(confirmation.type === 'revoke' ? 'revokeLink' : 'regenerateLink')" :message="t(confirmation.type === 'revoke' ? 'revokeLinkConfirm' : 'regenerateLinkConfirm')" :confirm-label="t(confirmation.type === 'revoke' ? 'revokeLink' : 'regenerateLink')" :busy="busy" :error="error" :t="t" @cancel="cancelConfirmation" @confirm="confirmAction" />
    </div>
  </div>
</template>
<script setup>
import AppSelect from './AppSelect.vue'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { isComposeKey, restoreDialogFocus, trapDialogFocus } from './dialogFocus'
import { buildInviteLink, inferInviteExpiryDays } from '../lib/invite'
const props = defineProps({ open: Boolean, tripId: String, name: String, user: Object, role: { type: String, default: 'owner' }, people: { type: Array, default: () => [] }, store: Object, t: Function })
const emit = defineEmits(['close'])
const expiresInDays = ref(7), expiryChanged = ref(false), currentTime = ref(Date.now()), selectedRole = ref('editor')
let expiryTimer
watch(() => props.open, open => {
  clearInterval(expiryTimer)
  currentTime.value = Date.now()
  if (open) expiryTimer = setInterval(() => { currentTime.value = Date.now() }, 1000)
}, { immediate: true })
onUnmounted(() => clearInterval(expiryTimer))
const invites = ref([]), busy = ref(false), loading = ref(false), error = ref('')
const panel = ref(null), confirmPanel = ref(null), confirmation = ref(null), copiedToken = ref(null), manualToken = ref(null)
let copiedTimer, previousFocus, previousOverflow, confirmationFocus, scrollLocked = false
let generation = 0
const roleButtons = {}
function bindRole(role, el) { if (el) roleButtons[role] = el }
const canShare = computed(() => ['owner', 'editor'].includes(props.role))
const canManage = invite => props.role === 'owner' || (props.role === 'editor' && invite.createdBy === props.user?.uid)
const visibleInvites = computed(() => invites.value.filter(canManage))
const listedInvites = computed(() => visibleInvites.value.filter(invite => !invite.revoked))
const active = role => visibleInvites.value.filter(invite => invite.role === role && !invite.revoked)
const isExpired = invite => invite.expired || (invite.expiresAt != null && invite.expiresAt <= currentTime.value)
const usable = role => active(role).find(invite => !isExpired(invite))
const primaryInvite = computed(() => usable(selectedRole.value))
const primaryLabel = computed(() => {
  if (copiedToken.value && primaryInvite.value?.token === copiedToken.value) return props.t('copiedInline')
  return props.t(primaryInvite.value ? 'copyLink' : 'createLink')
})
const manualLink = computed(() => {
  const invite = invites.value.find(row => row.token === manualToken.value)
  // 手動連結只在仍可用、且身分等於目前選取時顯示，避免把可編輯或已失效連結傳出去（重新設計 4/4）。
  if (!invite || invite.revoked || isExpired(invite) || invite.role !== selectedRole.value) return ''
  return link(invite.token)
})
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
  invites.value = []; confirmation.value = null; resetCopied(); manualToken.value = null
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
async function writeClipboard(text) {
  try { await navigator.clipboard.writeText(text) }
  catch {
    const previousCopyFocus = document.activeElement
    const input = document.createElement('textarea')
    input.value = text; input.style.position = 'fixed'; input.style.opacity = '0'; document.body.append(input); input.select()
    try { if (!document.execCommand('copy')) throw new Error(props.t('copyManual')) }
    finally { input.remove(); previousCopyFocus?.focus?.() }
  }
}
function markCopied(token, copyGeneration) {
  if (copyGeneration !== generation) return
  resetCopied()
  manualToken.value = null
  copiedToken.value = token
  copiedTimer = setTimeout(() => { copiedToken.value = null }, 2000)
}
async function copy(token) {
  const copyGeneration = generation
  const invite = invites.value.find(invite => invite.token === token)
  if (!invite || invite.revoked || isExpired(invite) || busy.value) return
  await run(async () => {
    try {
      await writeClipboard(link(token))
      markCopied(token, copyGeneration)
    } catch {
      if (copyGeneration !== generation) return
      // 連結已在，只是瀏覽器擋住複製；不要當成建立失敗，也不要再建一條（重新設計 4/4）。
      manualToken.value = token
    }
  })
}
async function createAndCopy(role) {
  if (!canShare.value || busy.value || loading.value) return
  const id = props.tripId, token = generation
  return run(async () => {
    const old = active(role).filter(canManage)
    const invite = await props.store.createInvite(id, role, props.name, props.user, old.map(invite => invite.token), expiresInDays.value)
    if (token !== generation) return
    old.forEach(invite => { invite.revoked = true }); invites.value.unshift(invite)
    try {
      await writeClipboard(link(invite.token))
      markCopied(invite.token, token)
    } catch {
      if (token !== generation) return
      manualToken.value = invite.token
    }
  })
}
function primaryAction() {
  if (busy.value || loading.value) return
  const invite = primaryInvite.value
  return invite ? copy(invite.token) : createAndCopy(selectedRole.value)
}
function resetCopied() {
  clearTimeout(copiedTimer)
  copiedToken.value = null
}
function requestConfirmation(type, invite) {
  if (busy.value || !canManage(invite)) return
  error.value = ''
  confirmation.value = { type, invite }
}
async function confirmAction() {
  const action = confirmation.value
  if (!action || busy.value) return
  if (action.type === 'revoke') await revoke(action.invite)
  else await create(action.invite.role)
  if (!error.value) confirmation.value = null
}
function cancelConfirmation() {
  if (busy.value) return
  confirmation.value = null
}
function dismissConfirmation(event) {
  if (busy.value) return
  if (event.target === event.currentTarget.firstElementChild) confirmation.value = null
}
function confirmationKeydown(event) {
  if (event.key === 'Escape') {
    if (isComposeKey(event)) return
    event.stopPropagation()
    cancelConfirmation()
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
function close() {
  if (confirmation.value) return
  emit('close')
}
function onEsc(event) {
  if (isComposeKey(event)) return
  if (confirmation.value) { cancelConfirmation(); return }
  close()
}
function onRoleKey(event) {
  if (isComposeKey(event)) return
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  selectedRole.value = ['ArrowLeft', 'ArrowUp', 'Home'].includes(event.key) ? 'editor' : 'viewer'
  nextTick(() => roleButtons[selectedRole.value]?.focus?.())
}
function releaseFocus() {
  if (!scrollLocked) return
  if (globalThis.document?.body) document.body.style.overflow = previousOverflow
  scrollLocked = false
  previousFocus?.focus?.()
}
watch(busy, () => {
  nextTick(() => { if (!confirmation.value) restoreDialogFocus(panel.value) })
})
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
  trapDialogFocus(event, container)
}
</script>
<style scoped>
.share-panel { max-height: calc(100vh - 2rem); max-height: calc(100dvh - 2rem); padding-bottom: max(1rem, env(safe-area-inset-bottom)); }
</style>
