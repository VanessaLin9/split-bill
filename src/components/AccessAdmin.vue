<template>
  <MenuDialog :title="t('cloudUsers')" :t="t" contained @close="$emit('close')">
    <div class="dialog-scroll">
      <div class="share-roles mb-3" role="tablist">
        <button v-for="value in ['pending', 'processed']" :key="value" type="button" class="share-role" role="tab" :aria-selected="filter === value" @click="filter = value">{{ t(value === 'pending' ? 'accessPendingTab' : 'accessProcessed') }}</button>
      </div>
      <label class="block text-sm" for="access-search">{{ t('accessSearch') }}</label>
      <input id="access-search" :value="search" @input="search = $event.target.value" type="search" class="field-soft mb-3" />
      <p v-if="loading" role="status">{{ t('cloudLoading') }}</p>
      <div v-if="error" role="alert" class="text-danger mb-3">{{ t('accessWriteError') }} <button class="btn btn-text" :disabled="!!busy" @click="$emit('retry')">{{ t('retrySync') }}</button></div>
      <ul class="space-y-3">
        <li v-for="row in filtered" :key="row.uid" class="people-row access-user-row items-start">
          <MemberCircle :name="row.displayName || row.email" />
          <div class="people-main break-words space-y-1">
            <p class="font-medium">{{ row.displayName }}</p><p>{{ row.email }}</p>
            <p class="text-sm text-mute">{{ t('accessRequestedAt') }}: {{ date(row.requestedAt) }}</p>
            <p>{{ t(`accessStatus_${row.status}`) }}</p>
            <p class="text-sm text-mute">{{ t('accessDecidedAt') }}: {{ date(row.decidedAt) }}</p>
            <div class="flex flex-wrap gap-2 pt-2">
              <button v-if="row.status === 'pending'" :disabled="!!busy" class="btn btn-primary" @click="$emit('decide', row.uid, 'approved')">{{ t('accessApprove') }}</button>
              <button v-if="row.status === 'pending'" :disabled="!!busy" class="btn btn-secondary" @click="$emit('decide', row.uid, 'rejected')">{{ t('accessReject') }}</button>
              <button v-if="row.status === 'approved'" :disabled="!!busy" class="btn btn-danger" @click="suspending = row">{{ t('accessSuspend') }}</button>
              <button v-if="['rejected', 'suspended'].includes(row.status)" :disabled="!!busy" class="btn btn-primary" @click="$emit('decide', row.uid, 'approved')">{{ t('accessRestore') }}</button>
            </div>
          </div>
        </li>
      </ul>
      <p v-if="!loading && !filtered.length" class="py-4 text-mute">{{ t('accessEmpty') }}</p>
    </div>
    <ConfirmDialog v-if="suspending" :open="true" :title="t('accessSuspend')" :message="t('accessSuspendConfirm').replace('{name}', `${suspending.displayName} (${suspending.email})`)" :confirm-label="t('accessSuspend')" :t="t" :busy="!!busy" @cancel="suspending = null" @confirm="suspend" />
  </MenuDialog>
</template>
<script setup>
import { computed, ref } from 'vue'
import MenuDialog from './MenuDialog.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import MemberCircle from './MemberCircle.vue'
const props = defineProps({ rows: Array, loading: Boolean, error: String, busy: String, t: Function })
const emit = defineEmits(['close', 'retry', 'decide'])
const filter = ref('pending'), search = ref(''), suspending = ref(null)
const filtered = computed(() => (props.rows || []).filter(row => (filter.value === 'pending' ? row.status === 'pending' : row.status !== 'pending') && row.email.toLowerCase().includes(search.value.trim().toLowerCase())))
const date = value => value?.toDate?.().toLocaleString() || '—'
function suspend() { emit('decide', suspending.value.uid, 'suspended'); suspending.value = null }
</script>
