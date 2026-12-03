<template>
  <main class="relative z-10 flex flex-1 min-h-[100svh] items-center justify-center overflow-y-auto px-6 py-12 text-white">
    <JoinDialog v-if="join && mode !== 'checking'" :join="join" :busy="busy" :error="error" :t="t" @sign-in="$emit('sign-in')" @retry="$emit('retry-join')" @close="$emit('local')" />
    <section v-else class="w-full max-w-md space-y-6">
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
        <button class="min-h-11 text-sm text-blue-200 underline" @click="$emit('local')">{{ t('switchToLocal') }}</button>
        <button class="block min-h-11 text-sm text-blue-200 underline" @click="$emit('sign-out')">{{ t('signOut') }}</button>
      </template>
      <p v-else role="status" aria-live="polite">{{ t(mode === 'checking' ? 'checkingAuth' : 'cloudLoading') }}</p>
    </section>
  </main>
</template>
<script setup>
import JoinDialog from './JoinDialog.vue'
import InAppBrowserNotice from './InAppBrowserNotice.vue'
defineProps({ mode: String, join: Object, busy: Boolean, error: String, banner: String, t: Function })
defineEmits(['sign-in', 'sign-out', 'local', 'retry-join', 'new', 'retry'])
</script>
