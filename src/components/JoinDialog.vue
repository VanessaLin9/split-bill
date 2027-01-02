<template>
  <EntryCard v-if="join" :title="join.state === 'logged-out' ? t('inviteLoginTitle').replace('{name}', join.tripName || t('sharedTrip')) : t('joinTitle')" :label="t('joinTitle')" :filled="hasBody">
    <template #intro>
      <p :role="errors.includes(join.state) ? 'alert' : 'status'" class="entry-card-desc">{{ t(messages[join.state] || 'cloudLoading') }}</p>
      <p v-if="join.tripName && join.state !== 'logged-out'" class="break-words">{{ join.tripName }}</p>
    </template>
    <InAppBrowserNotice v-if="join.state === 'logged-out'" :pending="join" :error="error" :t="t" />
    <p v-if="error" role="alert" class="text-danger">{{ t('authError') }}</p>
    <button v-if="join.state === 'logged-out'" :disabled="busy" class="btn btn-primary w-full" @click="$emit('sign-in')">{{ t('googleSignIn') }}</button>
    <button v-if="errors.includes(join.state)" class="btn btn-primary w-full" @click="$emit('retry')">{{ t('retrySync') }}</button>
    <button v-if="!['joining', 'loading'].includes(join.state)" class="btn btn-text w-full" @click="$emit('close')">{{ t(join.state === 'logged-out' ? 'cancelInviteLocal' : 'switchToLocal') }}</button>
  </EntryCard>
</template>
<script setup>
import InAppBrowserNotice from './InAppBrowserNotice.vue'
import EntryCard from './EntryCard.vue'
import { computed } from 'vue'
const props = defineProps({ join: Object, busy: Boolean, error: String, t: Function })
defineEmits(['sign-in', 'close', 'retry'])
const errors = ['expired', 'invalid', 'denied', 'offline']
const hasBody = computed(() => !!props.error || !['joining', 'loading'].includes(props.join?.state))
const messages = { access: 'joinAfterApproval', unconfigured: 'joinUnconfigured', 'logged-out': 'joinLoggedOut',
  expired: 'joinExpired', invalid: 'joinInvalid', denied: 'joinDenied', offline: 'joinOffline', loading: 'cloudLoading', joining: 'cloudLoading' }
</script>
