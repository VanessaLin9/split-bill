<template>
  <aside v-if="['none', 'pending', 'error'].includes(status)" role="status" class="relative shrink-0 flex flex-wrap items-center gap-2 border-b border-white/10 bg-blue-950 px-4 py-2 text-sm text-blue-100">
    <span>{{ t(status === 'error' ? 'accessError' : status === 'pending' ? 'accessPending' : 'accessSoon') }}</span>
    <button v-if="status === 'none'" :disabled="busy" class="min-h-11 px-2 underline disabled:opacity-50" @click="$emit('apply')">{{ t('requestAccess') }}</button>
    <button v-if="status === 'error'" class="min-h-11 px-2 underline" @click="$emit('retry')">{{ t('retrySync') }}</button>
    <span v-if="error && status !== 'error'" role="alert">{{ t('accessWriteError') }}</span>
  </aside>
</template>
<script setup>
defineProps({ status: String, busy: Boolean, error: String, t: Function })
defineEmits(['apply', 'retry'])
</script>
