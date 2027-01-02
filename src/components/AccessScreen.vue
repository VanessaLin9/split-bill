<template>
  <EntryCard :title="t('accessTitle')" :label="t('accessTitle')">
    <template #intro>
      <p role="status" class="entry-card-desc">{{ t(messages[status] || 'checkingAuth') }}</p>
      <p v-if="invite" class="text-mute">{{ t('joinAfterApproval') }}</p>
      <p v-if="error && status !== 'error'" role="alert" class="text-danger">{{ t('accessWriteError') }}</p>
    </template>
    <button v-if="status === 'none'" :disabled="busy" class="btn btn-primary w-full" @click="$emit('apply')">{{ t('requestAccess') }}</button>
    <button v-if="status === 'error'" class="btn btn-primary w-full" @click="$emit('retry')">{{ t('retrySync') }}</button>
    <button class="btn w-full" :class="status === 'none' || status === 'error' ? 'btn-text' : 'btn-secondary'" @click="$emit('local')">{{ t('tryLocal') }}</button>
    <button class="btn btn-text w-full" @click="$emit('sign-out')">{{ t('signOut') }}</button>
  </EntryCard>
</template>
<script setup>
import EntryCard from './EntryCard.vue'
defineProps({ status: String, error: String, busy: Boolean, invite: Boolean, t: Function })
defineEmits(['apply', 'retry', 'local', 'sign-out'])
const messages = { none: 'accessIntro', pending: 'accessPending', rejected: 'accessRejected', suspended: 'accessSuspended', error: 'accessError' }
</script>
