<template>
  <div v-if="browser || browserLoginError(error)" class="rounded-xl border border-amber-300/40 bg-amber-300/10 p-4 space-y-3 text-sm text-amber-100" role="note">
    <p>{{ t('inAppBrowserHint') }}</p>
    <p>{{ t('openBrowserHint') }}</p>
    <button class="min-h-11 rounded-lg border border-white/30 px-4" @click="copy">{{ t(copied ? 'copiedInline' : 'copyLink') }}</button>
    <p v-if="copyFailed" role="alert">{{ t('copyManual') }} <input readonly :value="link" :aria-label="t('copyLink')" class="w-full bg-slate-800 p-2" /></p>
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
