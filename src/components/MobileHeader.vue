<template>
  <header class="shrink-0 border-b border-white/10 bg-slate-900/80 text-white">
    <div class="flex min-w-0 items-center gap-2 px-3 py-1">
      <button :aria-label="t('myTrips')" aria-haspopup="dialog" :aria-expanded="menu === 'trips'" class="flex flex-1 min-w-0 min-h-11 items-center gap-2 text-left" @click="menu = 'trips'">
        <span class="truncate font-semibold">{{ busy && activeId ? t('cloudLoading') : name || t('untitled') }}</span>
        <span v-if="local" class="shrink-0 rounded bg-white/10 px-1.5 py-1 text-[10px]">{{ t('localTrip') }}</span>
        <span aria-hidden="true" class="shrink-0">⌄</span>
      </button>
      <button v-if="configured && !user" :disabled="authBusy" class="min-h-11 shrink-0 px-2 text-sm" @click="$emit('sign-in')">{{ t('signIn') }}</button>
      <button v-if="configured && user" :aria-label="t('accountMenu')" aria-haspopup="dialog" :aria-expanded="menu === 'account'" class="min-h-11 min-w-11 flex items-center justify-center" @click="menu = 'account'">
        <img v-if="user.photoURL" :src="user.photoURL" alt="" referrerpolicy="no-referrer" class="h-8 w-8 rounded-full" />
        <svg v-else aria-hidden="true" class="h-7 w-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-width="2" d="M12 12a4 4 0 100-8 4 4 0 000 8zm-7 9v-2a7 7 0 0114 0v2H5z" /></svg>
      </button>
      <button v-else :aria-label="t('settings')" aria-haspopup="dialog" :aria-expanded="menu === 'account'" class="min-h-11 min-w-11 text-xl" @click="menu = 'account'"><span aria-hidden="true">⚙</span></button>
    </div>
  </header>
  <MenuDialog v-if="menu" :title="t(menu === 'trips' ? 'myTrips' : configured && user ? 'accountMenu' : 'settings')" :t="t" @close="menu = ''">
    <template v-if="menu === 'trips'">
      <p class="break-words font-semibold mb-2">{{ name || t('untitled') }}</p>
      <p class="text-sm text-blue-200 mb-3">{{ t(local ? 'localOnly' : role) }}</p>
      <template v-if="configured && user && !cloudBlocked">
        <ul class="space-y-1 mb-3">
          <li v-for="item in trips" :key="item.id">
            <button :disabled="busy" :aria-current="item.id === activeId ? 'true' : undefined" class="w-full min-h-11 rounded-lg px-3 py-2 text-left break-words border border-white/20" :class="item.id === activeId ? 'bg-blue-500/30' : ''" @click="act('select', item.id)">
              {{ item.name || t('untitled') }} <span v-if="item.id === activeId">· {{ t('currentTrip') }}</span>
            </button>
          </li>
        </ul>
        <div class="flex flex-col gap-2 mb-4">
          <p v-if="quotaMessage" role="status" class="text-amber-200">{{ quotaMessage }}</p>
          <button :disabled="busy || !!quotaMessage" class="menu-action" @click="act('new')">{{ t('newTrip') }}</button>
          <button :disabled="busy" class="menu-action" @click="act('upload')">{{ t('uploadLocal') }}</button>
        </div>
      </template>
      <h3 class="font-medium mb-2">{{ t('tripSettings') }}</h3>
      <form v-if="canRename" class="flex flex-wrap gap-2 mb-3" @submit.prevent="act('rename', draft)">
        <label class="w-full text-sm" for="mobile-trip-name">{{ t('tripName') }}</label>
        <input id="mobile-trip-name" :value="draft" @input="draft = $event.target.value" :disabled="busy" class="min-w-0 flex-1 rounded border border-white/20 bg-slate-800 px-3 min-h-11" />
        <button :disabled="busy" class="menu-action">{{ t('renameTrip') }}</button>
      </form>
      <div class="flex flex-col gap-2">
        <button v-if="cloud && canEdit" :disabled="busy" class="menu-action" @click="act('share')">{{ t('shareTrip') }}</button>
        <button v-if="cloud" :disabled="busy" class="menu-action" @click="act('people')">{{ t('accountMembers') }}</button>
        <button v-if="cloud && role !== 'owner'" :disabled="busy" class="menu-action" @click="act('people')">{{ t('leaveTrip') }}</button>
        <button v-if="cloud && role === 'owner'" :disabled="busy" class="menu-action text-red-200" @click="act('delete')">{{ t('deleteTrip') }}</button>
        <button v-if="!readOnly && (!activeId || role === 'owner')" :disabled="busy" class="menu-action text-red-200 border-red-300/40 bg-red-950/40" @click="act('restore')">{{ t('clearAllData') }}</button>
      </div>
    </template>
    <div v-else class="space-y-3">
      <div v-if="configured && user" class="break-words"><p>{{ user.displayName }}</p><p class="text-sm text-blue-200">{{ user.email }}</p></div>
      <button v-if="cloudBlocked" class="menu-action w-full" @click="act('access')">{{ t('accessTitle') }}</button>
      <button v-if="isAdmin" class="menu-action w-full" @click="act('admin')">{{ t('cloudUsers') }} <span class="rounded bg-blue-600 px-2">{{ pendingCount }}</span></button>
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
const menu = ref(''), draft = ref('')
const cloud = computed(() => !!(props.configured && props.user && props.activeId))
const local = computed(() => !cloud.value || props.status === 'local')
const canEdit = computed(() => ['owner', 'editor'].includes(props.role))
const canRename = computed(() => !props.readOnly && (!cloud.value || canEdit.value))
watch(menu, () => { draft.value = props.name || '' })
watch(() => [props.activeId, props.user?.uid], () => { menu.value = '' })
async function act(action, value) {
  menu.value = ''
  await nextTick()
  emit(action, value)
}
</script>
<style scoped>
.menu-action { min-height: 44px; border: 1px solid #ffffff33; border-radius: .5rem; padding: .5rem .75rem; text-align: left; }
</style>
