<template>
  <main class="relative z-10 flex flex-1 min-h-[100svh] items-center justify-center overflow-y-auto px-6 py-12 text-white">
    <AccessScreen v-if="mode === 'access'" :status="accessStatus" :error="accessError" :busy="busy" :invite="!!join" :t="t" @apply="$emit('apply')" @retry="$emit('retry-access')" @local="$emit('local')" @sign-out="$emit('sign-out')" />
    <JoinDialog v-else-if="join && !['checking', 'loading'].includes(mode)" :join="join" :busy="busy" :error="error" :t="t" @sign-in="$emit('sign-in')" @retry="$emit('retry-join')" @close="$emit('local')" />
    <section v-else class="w-full max-w-md space-y-6">
      <button v-if="isAdmin" class="min-h-11 rounded-lg border border-white/20 px-3" @click="$emit('admin')">{{ t('cloudUsers') }} <span class="rounded bg-blue-600 px-2">{{ pendingCount }}</span></button>
      <h1 class="text-3xl font-bold">{{ t(mode === 'home' ? 'cloudHome' : 'title') }}</h1>
      <template v-if="mode === 'login'">
        <p class="text-blue-100">{{ t('loginIntro') }}</p>
        <InAppBrowserNotice :error="error" :t="t" />
        <p v-if="error" role="alert" class="text-amber-200">{{ t('authError') }}</p>
        <button :disabled="busy" class="w-full min-h-12 rounded-xl bg-blue-600 px-5 py-3 text-lg disabled:opacity-50" @click="$emit('sign-in')">{{ t('googleSignIn') }}</button>
        <button class="min-h-11 text-sm text-blue-200 underline" @click="$emit('local')">{{ t('tryLocal') }}</button>
      </template>
      <template v-else-if="mode === 'home'">
        <p v-if="banner" role="alert">{{ t(banner) }}</p>
        <p v-else>{{ t(error ? 'syncError' : 'cloudHomeIntro') }}</p>
        <button v-if="error" class="min-h-11 underline" @click="$emit('retry')">{{ t('retrySync') }}</button>
        <button :disabled="busy" class="w-full min-h-12 rounded-xl bg-blue-600 px-5 py-3 disabled:opacity-50" @click="$emit('new')">{{ t('newTrip') }}</button>
        <p v-if="quotaMessage" role="status" class="text-amber-200">{{ quotaMessage }}</p>
        <button class="min-h-11 text-sm text-blue-200 underline" @click="$emit('local')">{{ t('switchToLocal') }}</button>
        <button class="block min-h-11 text-sm text-blue-200 underline" @click="$emit('sign-out')">{{ t('signOut') }}</button>
      </template>
      <p v-else role="status" aria-live="polite">{{ t(mode === 'checking' ? 'checkingAuth' : 'cloudLoading') }}</p>
    </section>
  </main>
</template>
<script setup>
import AccessScreen from './AccessScreen.vue'
import JoinDialog from './JoinDialog.vue'
import InAppBrowserNotice from './InAppBrowserNotice.vue'
defineProps({ quotaMessage: String, isAdmin: Boolean, pendingCount: Number, mode: String, accessStatus: String, accessError: String, join: Object, busy: Boolean, error: String, banner: String, t: Function })
defineEmits(['sign-in', 'sign-out', 'local', 'retry-join', 'new', 'retry', 'apply', 'retry-access', 'admin'])
</script>
