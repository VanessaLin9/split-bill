<template>
  <section class="w-full max-w-md space-y-5 text-white" :aria-label="t('accessTitle')">
    <h1 class="text-2xl font-semibold">{{ t('accessTitle') }}</h1>
    <p role="status">{{ t(messages[status] || 'checkingAuth') }}</p>
    <p v-if="invite" class="text-blue-200">{{ t('joinAfterApproval') }}</p>
    <p v-if="error && status !== 'error'" role="alert" class="text-amber-200">{{ t('accessWriteError') }}</p>
    <button v-if="status === 'none'" :disabled="busy" class="w-full min-h-12 rounded-xl bg-blue-600 px-4 py-3 disabled:opacity-50" @click="$emit('apply')">{{ t('requestAccess') }}</button>
    <button v-if="status === 'error'" class="min-h-11 px-3 underline" @click="$emit('retry')">{{ t('retrySync') }}</button>
    <button class="block min-h-11 text-sm text-blue-200 underline" @click="$emit('local')">{{ t('tryLocal') }}</button>
    <button class="block min-h-11 text-sm text-blue-200 underline" @click="$emit('sign-out')">{{ t('signOut') }}</button>
  </section>
</template>
<script setup>
defineProps({ status: String, error: String, busy: Boolean, invite: Boolean, t: Function })
defineEmits(['apply', 'retry', 'local', 'sign-out'])
const messages = { none: 'accessIntro', pending: 'accessPending', rejected: 'accessRejected', suspended: 'accessSuspended', error: 'accessError' }
</script>
