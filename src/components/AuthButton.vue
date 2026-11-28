<template>
  <div v-if="configured" class="flex flex-wrap items-center justify-end gap-2 text-xs text-white">
    <template v-if="user">
      <img v-if="user.photoURL" :src="user.photoURL" alt="" referrerpolicy="no-referrer" class="w-7 h-7 rounded-full" />
      <span class="max-w-32 truncate" :title="user.email">
        <span class="block truncate">{{ user.displayName || user.email }}</span>
        <span class="block truncate text-white/60 text-[10px]">{{ user.email }}</span>
      </span>
      <button class="rounded border border-white/20 px-2 py-1" :disabled="busy" @click="$emit('sign-out')">{{ t('signOut') }}</button>
    </template>
    <button v-else class="rounded-lg border border-white/20 bg-white/10 px-3 py-2 disabled:opacity-50" :disabled="busy" @click="$emit('sign-in')">{{ t('googleSignIn') }}</button>
    <span v-if="error" role="alert" class="w-full text-amber-200">{{ t('authError') }} ({{ error }})</span>
  </div>
</template>
<script setup>
defineProps({ configured: Boolean, user: Object, busy: Boolean, error: String, t: Function })
defineEmits(['sign-in', 'sign-out'])
</script>
