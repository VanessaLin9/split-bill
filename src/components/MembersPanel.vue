<template>
  <div class="p-4">
    <div class="flex items-center gap-2 mb-4">
      <div class="p-1.5 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg">
        <svg class="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="userGroupIconPath" />
        </svg>
      </div>
      <h2 class="text-lg text-white font-semibold">{{ t('memberManagement') }} · {{ members.length }}</h2>
    </div>

    <div v-if="!readOnly" class="flex gap-2 mb-4">
      <input
        :value="newMember"
        @input="$emit('update:newMember', $event.target.value)"
        type="text"
        :placeholder="t('memberName')"
        class="min-w-0 flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
        @keyup.enter="$emit('add-member')"
      />
      <button
        :aria-label="t('addMember')" @click="$emit('add-member')"
        class="bg-gradient-to-r from-blue-500 to-indigo-600 text-white px-4 py-2 rounded-lg hover:from-blue-600 hover:to-indigo-700 transition-all"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      </button>
    </div>

    <div class="space-y-2">
      <div
        v-for="member in members"
        :key="member.id"
        class="flex flex-wrap items-center gap-2 bg-white/10 rounded-lg px-3 py-2 border border-white/10"
      >
        <div class="min-w-0 flex-1 text-white">
          <span class="break-words">{{ member.name }}</span>
          <span v-if="cloudTrip && member.claimedBy" class="flex items-center gap-1 text-xs text-blue-100 mt-1">
            <img v-if="account(member.claimedBy)?.photoURL" :src="account(member.claimedBy).photoURL" alt="" referrerpolicy="no-referrer" class="w-5 h-5 rounded-full" />
            <span class="truncate">{{ account(member.claimedBy)?.displayName || member.claimedBy }}</span>
          </span>
        </div>
        <template v-if="cloudTrip && user">
          <button v-if="!member.claimedBy && !myClaimId" :disabled="claimBusy" type="button" class="min-h-11 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300" @click="$emit('claim', member.id)">{{ t('claimMember') }}</button>
          <button v-else-if="member.claimedBy === user.uid" :disabled="claimBusy" class="text-xs text-blue-200 py-1" @click="$emit('unclaim', user.uid)">{{ t('unclaimMember') }}</button>
          <button v-else-if="member.claimedBy && role === 'owner'" :disabled="claimBusy" class="text-xs text-amber-200 py-1" @click="clearing = member">{{ t('clearClaim') }}</button>
        </template>
        <button v-if="!readOnly"
          @click="$emit('remove-member', member)"
          :aria-label="t('removeSplitMember').replace('{name}', member.name)"
          class="text-red-400 hover:text-red-300 p-1"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
    <ConfirmDialog v-if="clearing" :open="true" :title="t('clearClaim')" :message="t('clearClaimConfirm').replace('{name}', clearing.name)" :t="t" @cancel="clearing = null" @confirm="clearClaim" />
  </div>
</template>

<script setup>
import { defineAsyncComponent, ref } from 'vue'
import { userGroupIconPath } from '../config/icons'
const ConfirmDialog = defineAsyncComponent(() => import('./ConfirmDialog.vue'))
const props = defineProps({ readOnly: Boolean, members: Array, newMember: String, t: Function,
  cloudTrip: Boolean, user: Object, role: String, myClaimId: String, claimBusy: Boolean,
  people: { type: Array, default: () => [] } })
const emit = defineEmits(['update:newMember', 'add-member', 'remove-member', 'claim', 'unclaim'])
const clearing = ref(null)
const account = uid => props.people.find(person => person.uid === uid)
function clearClaim() {
  const member = props.members.find(member => member.id === clearing.value?.id)
  if (props.cloudTrip && props.role === 'owner' && member?.claimedBy) emit('unclaim', member.claimedBy)
  clearing.value = null
}
</script>
