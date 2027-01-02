<template>
  <header class="mobile-header shrink-0">
    <div class="flex min-w-0 items-center gap-2 px-4 py-1">
      <button :aria-label="t('myTrips')" aria-haspopup="dialog" :aria-expanded="menu === 'trips'" class="flex min-h-11 min-w-0 flex-1 items-center gap-1 text-left" @click="menu = 'trips'">
        <span class="truncate text-lg font-semibold">{{ busy && activeId ? t('cloudLoading') : name || t('untitled') }}</span>
        <span v-if="local" class="shrink-0 rounded bg-soft px-1.5 py-1 text-[10px]">{{ t('localTrip') }}</span>
        <span aria-hidden="true" class="shrink-0 text-mute">⌄</span>
      </button>
      <button :aria-label="t('settings')" aria-haspopup="dialog" :aria-expanded="menu === 'account'" class="flex min-h-11 min-w-11 items-center justify-center text-ink" @click="menu = 'account'">
        <svg aria-hidden="true" class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-width="2" d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4" /></svg>
      </button>
    </div>
  </header>
  <MenuDialog v-if="menu" :title="t(menu === 'trips' ? 'myTrips' : 'settings')" :t="t" @close="menu = ''">
    <template v-if="menu === 'trips'">
      <template v-if="configured && user && !cloudBlocked">
        <ul class="mb-3 space-y-1">
          <li v-for="item in tripChoices" :key="item.id">
            <button :disabled="busy" :aria-current="item.id === currentTripId ? 'true' : undefined" class="flex w-full min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left" :class="item.id === currentTripId ? 'bg-soft font-semibold' : ''" @click="item.id !== currentTripId && act('select', item.id)">
              <span class="min-w-0 break-words">{{ item.name || t('untitled') }}</span>
              <span v-if="item.id === currentTripId" aria-hidden="true">✓</span>
            </button>
          </li>
        </ul>
        <p v-if="quotaMessage" role="status" class="mb-2 text-danger">{{ quotaMessage }}</p>
        <button :disabled="busy || !!quotaMessage" :aria-label="t('newTrip')" class="mb-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-soft px-3 font-semibold" @click="act('new')">+ {{ t('newTrip') }}</button>
      </template>
      <p v-else class="mb-3 break-words font-semibold">{{ name || t('untitled') }}</p>
      <p class="mb-3 text-sm text-mute">{{ t(local ? 'localOnly' : role) }}</p>
      <div class="flex flex-col">
        <button v-if="cloud && canEdit" :disabled="busy" class="menu-row" @click="act('share')">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.5 12a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zm12 6a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zm0-12a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" /></svg>
          {{ t('shareTrip') }}
        </button>
        <button v-if="cloud" :disabled="busy" class="menu-row" @click="act('people')">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 19v-1a4 4 0 00-4-4H8a4 4 0 00-4 4v1M12 11a3 3 0 100-6 3 3 0 000 6zm8 8v-1a3.5 3.5 0 00-2.5-3.35M16.5 5.2a3 3 0 010 5.6" /></svg>
          {{ t('accountMembers') }}
        </button>
        <button v-if="canRename && !renaming" :disabled="busy" class="menu-row" @click="startRename">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536M4 20h4l10.5-10.5a2.5 2.5 0 00-3.536-3.536L4.5 16.5V20z" /></svg>
          {{ t('renameTrip') }}
        </button>
        <form v-if="canRename && renaming" class="flex flex-wrap gap-2 py-2" @submit.prevent="submitRename">
          <label class="w-full text-sm" for="mobile-trip-name">{{ t('tripName') }}</label>
          <input id="mobile-trip-name" ref="nameInput" :value="draft" @input="draft = $event.target.value" :disabled="busy" class="min-h-11 min-w-0 flex-1 rounded border border-line bg-soft px-3" @keydown.enter="guardCompose" />
          <button :disabled="busy" class="btn btn-secondary">{{ t('renameTrip') }}</button>
        </form>
        <button v-if="configured && user && !cloudBlocked" :disabled="busy" class="menu-row" @click="act('upload')">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 16V5m0 0l-4 4m4-4l4 4M5 19h14" /></svg>
          {{ t('uploadLocal') }}
        </button>
        <button v-if="cloud && role !== 'owner'" :disabled="busy" class="menu-row" @click="act('people')">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 19v-1a4 4 0 00-4-4H8a4 4 0 00-4 4v1M12 11a3 3 0 100-6 3 3 0 000 6zm8 8v-1a3.5 3.5 0 00-2.5-3.35M16.5 5.2a3 3 0 010 5.6" /></svg>
          {{ t('leaveTrip') }}
        </button>
        <button v-if="!readOnly && (!activeId || role === 'owner')" :disabled="busy" class="menu-row is-danger" @click="act('restore')">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7h16M9 7V5h6v2m-8 0l1 13h8l1-13" /></svg>
          {{ t('clearAllData') }}
        </button>
        <button v-if="cloud && role === 'owner'" :disabled="busy" class="menu-row is-danger" @click="act('delete')">
          <svg aria-hidden="true" class="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 7h14M10 7V5h4v2m-7 0l1 13h8l1-13M10 11v6m4-6v6" /></svg>
          {{ t('deleteTrip') }}
        </button>
      </div>
    </template>
    <div v-else class="space-y-3">
      <div v-if="configured && user" class="break-words"><p>{{ user.displayName }}</p><p class="text-sm text-mute">{{ user.email }}</p></div>
      <button v-if="configured && !user" :disabled="authBusy" class="menu-action w-full" @click="act('sign-in')">{{ t('signIn') }}</button>
      <button v-if="cloudBlocked" class="menu-action w-full" @click="act('access')">{{ t('accessTitle') }}</button>
      <button v-if="isAdmin" class="menu-action w-full" @click="act('admin')">{{ t('cloudUsers') }} <span class="rounded bg-primary px-2">{{ pendingCount }}</span></button>
      <button class="menu-action w-full" @click="$emit('language')">{{ t('language') }} · {{ language === 'zh' ? 'English' : '繁體中文' }}</button>
      <button v-if="configured && user" :disabled="authBusy" class="menu-action w-full" @click="act('sign-out')">{{ t('signOut') }}</button>
    </div>
  </MenuDialog>
</template>
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import MenuDialog from './MenuDialog.vue'
const props = defineProps({ quotaMessage: String, cloudBlocked: Boolean, isAdmin: Boolean, pendingCount: Number, configured: Boolean, user: Object, authBusy: Boolean, name: String, activeId: String, status: String, role: String, readOnly: Boolean, trips: Array, busy: Boolean, language: String, t: Function })
const emit = defineEmits(['sign-in', 'sign-out', 'language', 'select', 'new', 'upload', 'rename', 'share', 'people', 'delete', 'restore', 'admin', 'access'])
const menu = ref(''), draft = ref(''), renaming = ref(false), nameInput = ref(null)
const cloud = computed(() => !!(props.configured && props.user && props.activeId))
const local = computed(() => !cloud.value || props.status === 'local')
const canEdit = computed(() => ['owner', 'editor'].includes(props.role))
const canRename = computed(() => !props.readOnly && (!cloud.value || canEdit.value))
const currentTripId = computed(() => props.activeId || 'local')
const tripChoices = computed(() => props.trips?.length ? props.trips : [{ id: currentTripId.value, name: props.name }])
watch(menu, () => { draft.value = props.name || ''; renaming.value = false })
watch(() => [props.activeId, props.user?.uid], () => { menu.value = '' })
function guardCompose(event) {
  if (event.isComposing || event.keyCode === 229) event.preventDefault()
}
async function startRename() {
  renaming.value = true
  await nextTick()
  nameInput.value?.focus?.()
}
function submitRename() {
  act('rename', draft.value)
}
async function act(action, value) {
  menu.value = ''
  await nextTick()
  emit(action, value)
}
</script>
<style scoped>
.mobile-header { background: var(--bg); color: var(--text); }
.menu-action { min-height: 44px; border: 1px solid var(--line); border-radius: 12px; padding: .5rem .75rem; text-align: left; background: var(--muted-bg); color: var(--text); }
.menu-row { display: flex; align-items: center; gap: .65rem; min-height: 44px; width: 100%; border: 0; border-top: 1px solid var(--line); padding: .7rem .25rem; text-align: left; background: transparent; color: var(--text); }
.menu-row.is-danger { color: var(--danger); }
.menu-icon { width: 1.15rem; height: 1.15rem; flex-shrink: 0; }
</style>
