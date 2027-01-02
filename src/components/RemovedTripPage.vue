<template>
  <main class="entry-page items-start">
    <EntryCard :label="t(removed.name ? 'tripRemovedNamed' : 'tripRemovedTitle').replace('{name}', removed.name)">
      <template #head>
        <h1 id="removed-trip-title" ref="heading" tabindex="-1" class="entry-card-title break-words">{{ t(removed.name ? 'tripRemovedNamed' : 'tripRemovedTitle').replace('{name}', removed.name) }}</h1>
        <p class="entry-card-desc">{{ t('tripRemovedHelp') }}</p>
        <p v-if="error" role="alert" class="text-danger">{{ t('accessWriteError') }}</p>
      </template>
      <div class="space-y-3">
        <h2 class="font-semibold">{{ t('chooseAnotherTrip') }}</h2>
        <button v-for="trip in trips" :key="trip.id" :disabled="busy" class="btn btn-secondary btn-start w-full break-words" @click="$emit('select', trip.id)">{{ trip.name || t('untitled') }}</button>
        <button v-if="localTrip" :disabled="busy" class="btn btn-secondary btn-start w-full break-words" @click="$emit('local')">{{ t('localTrip') }} · {{ localTrip.name || t('untitled') }}</button>
      </div>
      <button :disabled="busy" class="btn btn-primary w-full" @click="$emit('new')">{{ t('newTrip') }}</button>
      <p v-if="quotaMessage" role="status" class="text-danger">{{ quotaMessage }}</p>
      <button :disabled="busy" class="btn btn-text w-full" @click="$emit('home')">{{ t('backToTripHome') }}</button>
      <button :disabled="busy" class="btn btn-text w-full" @click="$emit('sign-out')">{{ t('signOut') }}</button>
    </EntryCard>
  </main>
</template>
<script setup>
import { nextTick, onMounted, ref } from 'vue'
import EntryCard from './EntryCard.vue'
defineProps({ quotaMessage: String, removed: Object, trips: Array, localTrip: Object, busy: Boolean, error: String, t: Function })
defineEmits(['select', 'local', 'new', 'home', 'sign-out'])
const heading = ref(null)
onMounted(() => nextTick(() => heading.value?.focus?.()))
</script>
