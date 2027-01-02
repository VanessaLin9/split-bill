<template>
  <main class="entry-page">
    <AccessScreen v-if="mode === 'access'" :status="accessStatus" :error="accessError" :busy="busy" :invite="!!join" :t="t" @apply="$emit('apply')" @retry="$emit('retry-access')" @local="$emit('local')" @sign-out="$emit('sign-out')" />
    <JoinDialog v-else-if="join && !['checking', 'loading'].includes(mode)" :join="join" :busy="busy" :error="error" :t="t" @sign-in="$emit('sign-in')" @retry="$emit('retry-join')" @close="$emit('local')" />
    <EntryCard v-else :title="pageTitle" :description="cardDescription" :description-role="['checking', 'loading'].includes(mode) ? 'status' : undefined" :filled="cardFilled">
      <template v-if="mode === 'login'">
        <InAppBrowserNotice :error="error" :t="t" />
        <p v-if="error" role="alert" class="text-danger">{{ t('authError') }}</p>
        <button :disabled="busy" class="btn btn-primary w-full" @click="$emit('sign-in')">{{ t('googleSignIn') }}</button>
        <button class="btn btn-text w-full" @click="$emit('local')">{{ t('tryLocal') }}</button>
        <button v-if="isAdmin" class="btn btn-secondary w-full" @click="$emit('admin')">{{ t('cloudUsers') }} <span class="pending-count">{{ pendingCount }}</span></button>
      </template>
      <template v-else-if="mode === 'home'">
        <button v-if="isAdmin" class="btn btn-secondary w-full" @click="$emit('admin')">{{ t('cloudUsers') }} <span class="pending-count">{{ pendingCount }}</span></button>
        <p v-if="banner" role="alert">{{ t(banner) }}</p>
        <button v-if="error" class="btn btn-text w-full" @click="$emit('retry')">{{ t('retrySync') }}</button>
        <button :disabled="busy" class="btn btn-primary w-full" @click="$emit('new')">{{ t('newTrip') }}</button>
        <p v-if="quotaMessage" role="status" class="text-danger">{{ quotaMessage }}</p>
        <button class="btn btn-text w-full" @click="$emit('local')">{{ t('switchToLocal') }}</button>
        <button class="btn btn-text w-full" @click="$emit('sign-out')">{{ t('signOut') }}</button>
      </template>
      <button v-else-if="isAdmin" class="btn btn-secondary w-full" @click="$emit('admin')">{{ t('cloudUsers') }} <span class="pending-count">{{ pendingCount }}</span></button>
    </EntryCard>
  </main>
</template>
<script setup>
import { computed } from 'vue'
import AccessScreen from './AccessScreen.vue'
import JoinDialog from './JoinDialog.vue'
import InAppBrowserNotice from './InAppBrowserNotice.vue'
import EntryCard from './EntryCard.vue'
const props = defineProps({ quotaMessage: String, isAdmin: Boolean, pendingCount: Number, mode: String, accessStatus: String, accessError: String, join: Object, busy: Boolean, error: String, banner: String, t: Function })
defineEmits(['sign-in', 'sign-out', 'local', 'retry-join', 'new', 'retry', 'apply', 'retry-access', 'admin'])
const pageTitle = computed(() => props.t(props.mode === 'home' ? 'cloudHome' : 'title'))
const cardFilled = computed(() => ['login', 'home'].includes(props.mode) || !!props.isAdmin)
const cardDescription = computed(() => {
  if (props.mode === 'login') return props.t('loginIntro')
  if (props.mode === 'home') return props.banner ? '' : props.t(props.error ? 'syncError' : 'cloudHomeIntro')
  if (props.mode === 'checking') return props.t('checkingAuth')
  if (props.mode === 'loading') return props.t('cloudLoading')
  return ''
})
</script>
