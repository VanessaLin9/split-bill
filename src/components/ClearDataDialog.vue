<template>
  <MenuDialog :title="t('clearAllData')" :t="t" @close="$emit('cancel')">
    <form class="space-y-4" @submit.prevent="confirm" @keydown.enter="guardCompose">
      <p class="break-words text-mute">{{ t('confirmClearAllData') }}</p>
      <label class="block space-y-2">
        <span class="block break-words text-ink">{{ t('clearDataPrompt').replace('{name}', expected) }}</span>
        <input :value="typed" :aria-label="t('clearDataInput')" :placeholder="t('clearDataInput')" autocomplete="off" spellcheck="false"
          class="field-soft"
          @input="typed = $event.target.value" />
      </label>
      <div class="dialog-actions">
        <button type="button" class="btn btn-text" @click="$emit('cancel')">{{ t('cancel') }}</button>
        <button type="submit" :disabled="!matches" class="btn btn-danger">{{ t('clearDataAction') }}</button>
      </div>
    </form>
  </MenuDialog>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import MenuDialog from './MenuDialog.vue'
import { isComposeKey } from './dialogFocus'
const props = defineProps({ name: String, t: Function })
const emit = defineEmits(['confirm', 'cancel'])
const typed = ref('')
const expected = computed(() => props.name?.trim() || props.t('clearDataWord'))
const matches = computed(() => typed.value.trim() === expected.value)
watch(expected, () => { typed.value = '' })
function confirm() {
  if (matches.value) emit('confirm', typed.value.trim())
}
function guardCompose(event) {
  // 注音選字的 Enter 還在組字，不能當成確認清除（重新設計 4/4）。
  if (isComposeKey(event)) event.preventDefault()
}
</script>
