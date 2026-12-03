<template>
  <section v-if="join" class="w-full max-w-md space-y-5 text-white" :aria-label="t('joinTitle')">
    <h1 class="text-2xl font-semibold">{{ join.state === 'logged-out' ? t('inviteLoginTitle').replace('{name}', join.tripName || t('sharedTrip')) : t('joinTitle') }}</h1>
    <p :role="errors.includes(join.state) ? 'alert' : 'status'">{{ t(messages[join.state] || 'cloudLoading') }}</p>
    <p v-if="join.tripName && join.state !== 'logged-out'">{{ join.tripName }}</p>
    <InAppBrowserNotice v-if="join.state === 'logged-out'" :pending="join" :error="error" :t="t" />
    <p v-if="error" role="alert" class="text-amber-200">{{ t('authError') }}</p>
    <button v-if="join.state === 'logged-out'" :disabled="busy" class="w-full min-h-12 rounded-xl bg-blue-600 px-5 py-3 text-lg disabled:opacity-50" @click="$emit('sign-in')">{{ t('googleSignIn') }}</button>
    <button v-if="errors.includes(join.state)" class="w-full min-h-12 rounded-xl bg-blue-600 px-5 py-3" @click="$emit('retry')">{{ t('retrySync') }}</button>
    <button v-if="!['joining', 'loading'].includes(join.state)" class="min-h-11 text-sm text-blue-200 underline" @click="$emit('close')">{{ t(join.state === 'logged-out' ? 'cancelInviteLocal' : 'switchToLocal') }}</button>
  </section>
</template>
<script setup>
import InAppBrowserNotice from './InAppBrowserNotice.vue'
defineProps({ join: Object, busy: Boolean, error: String, t: Function })
defineEmits(['sign-in', 'close', 'retry'])
const errors = ['expired', 'invalid', 'denied', 'offline']
const messages = { access: 'joinAfterApproval', unconfigured: 'joinUnconfigured', 'logged-out': 'joinLoggedOut',
  expired: 'joinExpired', invalid: 'joinInvalid', denied: 'joinDenied', offline: 'joinOffline', loading: 'cloudLoading', joining: 'cloudLoading' }
</script>
