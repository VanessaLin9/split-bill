<template>
  <main class="relative z-10 flex flex-1 min-h-0 items-start justify-center overflow-y-auto px-6 py-12 text-ink">
    <section class="w-full max-w-md space-y-6" aria-labelledby="removed-trip-title">
      <h1 id="removed-trip-title" ref="heading" tabindex="-1" class="text-2xl font-bold break-words">{{ t(removed.name ? 'tripRemovedNamed' : 'tripRemovedTitle').replace('{name}', removed.name) }}</h1>
      <p class="text-mute">{{ t('tripRemovedHelp') }}</p>
      <p v-if="error" role="alert" class="text-danger">{{ t('accessWriteError') }}</p>
      <div class="space-y-3">
        <h2 class="font-semibold">{{ t('chooseAnotherTrip') }}</h2>
        <button v-for="trip in trips" :key="trip.id" :disabled="busy" class="block w-full min-h-11 rounded-xl border border-line bg-soft px-4 py-3 text-left break-words hover:bg-soft disabled:opacity-50" @click="$emit('select', trip.id)">{{ trip.name || t('untitled') }}</button>
        <button v-if="localTrip" :disabled="busy" class="block w-full min-h-11 rounded-xl border border-line bg-soft px-4 py-3 text-left break-words hover:bg-soft" @click="$emit('local')">{{ t('localTrip') }} · {{ localTrip.name || t('untitled') }}</button>
      </div>
      <button :disabled="busy" class="w-full min-h-12 rounded-xl bg-primary px-5 py-3 disabled:opacity-50" @click="$emit('new')">{{ t('newTrip') }}</button>
      <p v-if="quotaMessage" role="status" class="text-danger">{{ quotaMessage }}</p>
      <button :disabled="busy" class="block min-h-11 text-mute underline" @click="$emit('home')">{{ t('backToTripHome') }}</button>
      <button :disabled="busy" class="block min-h-11 text-mute underline" @click="$emit('sign-out')">{{ t('signOut') }}</button>
    </section>
  </main>
</template>
<script setup>
import { nextTick, onMounted, ref } from 'vue'
defineProps({ quotaMessage: String, removed: Object, trips: Array, localTrip: Object, busy: Boolean, error: String, t: Function })
defineEmits(['select', 'local', 'new', 'home', 'sign-out'])
const heading = ref(null)
onMounted(() => nextTick(() => heading.value?.focus?.()))
</script>
