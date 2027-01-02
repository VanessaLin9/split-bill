<template>
  <div v-if="browser || browserLoginError(error)" class="card p-4 space-y-3 text-sm text-danger" role="note">
    <p>{{ t('inAppBrowserHint') }}</p>
    <p>{{ t('openBrowserHint') }}</p>
    <button class="btn btn-secondary" @click="copy">{{ t(copied ? 'copiedInline' : 'copyLink') }}</button>
    <p v-if="copyFailed" role="alert">{{ t('copyManual') }} <input readonly :value="link" :aria-label="t('copyLink')" class="field-soft mt-2" /></p>
  </div>
</template>
<script setup>
import { computed, ref } from 'vue'
import { browserLoginError, copyLoginLink, detectInAppBrowser, loginLink } from '../lib/inAppBrowser'
const props = defineProps({ pending: Object, error: String, t: Function })
const browser = detectInAppBrowser()
const copied = ref(false), copyFailed = ref(false)
const link = computed(() => loginLink(props.pending))
async function copy() { copied.value = await copyLoginLink(link.value); copyFailed.value = !copied.value }
</script>
