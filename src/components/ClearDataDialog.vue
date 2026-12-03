<template>
  <MenuDialog :title="t('clearAllData')" :t="t" @close="$emit('cancel')">
    <form class="space-y-4" @submit.prevent="confirm">
      <p class="rounded-lg border border-red-300/40 bg-red-950/40 p-3 text-red-100">{{ t('confirmClearAllData') }}</p>
      <label class="block space-y-2">
        <span class="block break-words">{{ t('clearDataPrompt').replace('{name}', expected) }}</span>
        <input :value="typed" :aria-label="t('clearDataInput')" autocomplete="off" spellcheck="false"
          class="min-h-11 w-full rounded-lg border border-white/30 bg-slate-800 px-3 text-white focus:outline focus:outline-2 focus:outline-red-300"
          @input="typed = $event.target.value" />
      </label>
      <div class="flex flex-wrap justify-end gap-3">
        <button type="button" class="min-h-11 rounded-lg border border-white/20 px-4" @click="$emit('cancel')">{{ t('cancel') }}</button>
        <button type="submit" :disabled="!matches" class="min-h-11 rounded-lg bg-red-700 px-4 font-semibold text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-40">{{ t('clearAllData') }}</button>
      </div>
    </form>
  </MenuDialog>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import MenuDialog from './MenuDialog.vue'
const props = defineProps({ name: String, t: Function })
const emit = defineEmits(['confirm', 'cancel'])
const typed = ref('')
const expected = computed(() => props.name?.trim() || props.t('clearDataWord'))
const matches = computed(() => typed.value.trim() === expected.value)
watch(expected, () => { typed.value = '' })
function confirm() {
  if (matches.value) emit('confirm', typed.value.trim())
}
</script>
