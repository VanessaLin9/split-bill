<template>
  <MenuDialog :title="t('cloudUsers')" :t="t" @close="$emit('close')">
    <div class="flex gap-2 mb-3">
      <button v-for="value in ['pending', 'processed']" :key="value" class="min-h-11 rounded-lg border border-white/20 px-3" :class="filter === value ? 'bg-blue-600' : ''" :aria-pressed="filter === value" @click="filter = value">{{ t(value === 'pending' ? 'accessPendingTab' : 'accessProcessed') }}</button>
    </div>
    <label class="block text-sm" for="access-search">{{ t('accessSearch') }}</label>
    <input id="access-search" :value="search" @input="search = $event.target.value" type="search" class="w-full min-h-11 rounded-lg bg-slate-800 px-3 mb-3" />
    <p v-if="loading" role="status">{{ t('cloudLoading') }}</p>
    <div v-if="error" role="alert" class="text-amber-200 mb-3">{{ t('accessWriteError') }} <button class="min-h-11 px-2 underline" :disabled="!!busy" @click="$emit('retry')">{{ t('retrySync') }}</button></div>
    <ul class="space-y-3">
      <li v-for="row in filtered" :key="row.uid" class="rounded-xl border border-white/20 p-3 break-words space-y-1">
        <p class="font-medium">{{ row.displayName }}</p><p>{{ row.email }}</p>
        <p class="text-sm text-blue-200">{{ t('accessRequestedAt') }}: {{ date(row.requestedAt) }}</p>
        <p>{{ t(`accessStatus_${row.status}`) }}</p>
        <p class="text-sm text-blue-200">{{ t('accessDecidedAt') }}: {{ date(row.decidedAt) }}</p>
        <div class="flex flex-wrap gap-2 pt-2">
          <button v-if="row.status === 'pending'" :disabled="!!busy" class="min-h-11 rounded-lg bg-blue-600 px-3" @click="$emit('decide', row.uid, 'approved')">{{ t('accessApprove') }}</button>
          <button v-if="row.status === 'pending'" :disabled="!!busy" class="min-h-11 rounded-lg border border-white/20 px-3" @click="$emit('decide', row.uid, 'rejected')">{{ t('accessReject') }}</button>
          <button v-if="row.status === 'approved'" :disabled="!!busy" class="min-h-11 rounded-lg border border-red-300/50 px-3 text-red-200" @click="suspending = row">{{ t('accessSuspend') }}</button>
          <button v-if="['rejected', 'suspended'].includes(row.status)" :disabled="!!busy" class="min-h-11 rounded-lg bg-blue-600 px-3" @click="$emit('decide', row.uid, 'approved')">{{ t('accessRestore') }}</button>
        </div>
      </li>
    </ul>
    <p v-if="!loading && !filtered.length" class="py-4 text-blue-200">{{ t('accessEmpty') }}</p>
    <ConfirmDialog v-if="suspending" :open="true" :title="t('accessSuspend')" :message="t('accessSuspendConfirm').replace('{name}', `${suspending.displayName} (${suspending.email})`)" :t="t" :busy="!!busy" @cancel="suspending = null" @confirm="suspend" />
  </MenuDialog>
</template>
<script setup>
import { computed, ref } from 'vue'
import MenuDialog from './MenuDialog.vue'
import ConfirmDialog from './ConfirmDialog.vue'
const props = defineProps({ rows: Array, loading: Boolean, error: String, busy: String, t: Function })
const emit = defineEmits(['close', 'retry', 'decide'])
const filter = ref('pending'), search = ref(''), suspending = ref(null)
const filtered = computed(() => (props.rows || []).filter(row => (filter.value === 'pending' ? row.status === 'pending' : row.status !== 'pending') && row.email.toLowerCase().includes(search.value.trim().toLowerCase())))
const date = value => value?.toDate?.().toLocaleString() || '—'
function suspend() { emit('decide', suspending.value.uid, 'suspended'); suspending.value = null }
</script>
