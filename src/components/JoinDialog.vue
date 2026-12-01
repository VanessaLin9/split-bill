<template>
  <div v-if="join" class="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4">
    <section role="dialog" aria-modal="true" :aria-label="t('joinTitle')" class="w-full max-w-md rounded-2xl bg-slate-900 border border-white/20 p-6 text-white">
      <h2 class="text-lg font-semibold mb-3">{{ t('joinTitle') }}</h2>
      <p class="mb-4">{{ t(messages[join.state] || 'cloudLoading') }}</p>
      <p v-if="join.tripName" class="mb-4">{{ join.tripName }} · {{ t(join.role) }}</p>
      <p v-if="join.code && join.state !== 'expired'" role="alert" class="text-amber-200 mb-4">{{ join.code }}</p>
      <div class="flex flex-wrap gap-4">
        <button v-if="join.state === 'logged-out'" :disabled="busy" @click="$emit('sign-in')">{{ t('joinSignIn') }}</button>
        <button v-if="join.state === 'confirm'" @click="$emit('join')">{{ t('joinTrip') }}</button>
        <button v-if="['offline', 'denied', 'invalid'].includes(join.state)" @click="$emit('retry')">{{ t('retrySync') }}</button>
        <button :disabled="join.state === 'joining'" @click="$emit('close')">{{ t('close') }}</button>
      </div>
    </section>
  </div>
</template>
<script setup>
defineProps({ join: Object, busy: Boolean, t: Function })
defineEmits(['sign-in', 'join', 'close', 'retry'])
const messages = { unconfigured: 'joinUnconfigured', 'logged-out': 'joinLoggedOut', confirm: 'joinConfirm',
  expired: 'joinExpired', invalid: 'joinInvalid', denied: 'joinDenied', offline: 'joinOffline', loading: 'cloudLoading', joining: 'syncing' }
</script>
