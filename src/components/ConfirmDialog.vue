<template>
  <div v-if="open" class="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4" @keydown.esc="$emit('cancel')">
    <section role="dialog" aria-modal="true" :aria-label="title" class="w-full max-w-md rounded-2xl bg-slate-900 border border-white/20 p-6 text-white shadow-xl">
      <h2 class="text-lg font-semibold mb-3">{{ title }}</h2>
      <p class="mb-5 break-words">{{ message }}</p>
      <p v-if="error" role="alert" class="mb-4 text-amber-200">{{ t('accessWriteError') }}</p>
      <div class="flex justify-end gap-4">
        <button :disabled="busy" @click="$emit('cancel')">{{ t('cancel') }}</button>
        <button :disabled="busy" class="rounded-lg bg-red-700 px-4 py-2" @click="$emit('confirm')">{{ t('confirm') }}</button>
      </div>
    </section>
  </div>
</template>
<script setup>
defineProps({ open: Boolean, title: String, message: String, busy: Boolean, error: String, t: Function })
defineEmits(['confirm', 'cancel'])
</script>
