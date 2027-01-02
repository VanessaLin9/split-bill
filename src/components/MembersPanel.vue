<template>
  <div :class="mobile ? 'min-w-0' : ''">
    <div :class="mobile ? 'card p-4' : ''">
      <h2 v-if="mobile" class="mb-4 text-lg font-semibold text-ink">{{ t('membersCount').replace('{count}', String(members.length)) }}</h2>
      <div v-if="!readOnly" class="mb-3 flex gap-2">
        <input
          :value="newMember"
          @input="$emit('update:newMember', $event.target.value)"
          type="text"
          :placeholder="t(mobile ? 'enterMemberName' : 'memberName')"
          :aria-label="t('memberName')"
          class="min-h-11 min-w-0 flex-1 rounded-xl bg-soft px-3 text-ink"
          @keydown.enter="onAddEnter"
        />
        <button :aria-label="t('addMember')" @click="$emit('add-member')" class="btn btn-secondary">{{ t(mobile ? 'addShort' : 'addMember') }}</button>
      </div>
      <div>
        <div v-for="member in members" :key="member.id" class="flex items-center gap-3 border-t border-line py-3">
          <MemberCircle :name="member.name" />
          <div class="min-w-0 flex-1 text-ink">
            <p class="break-words">{{ member.name }}</p>
            <p v-if="cloudTrip && member.claimedBy === user?.uid" class="mt-1 text-xs text-mute">{{ t('claimedYou') }}</p>
            <p v-else-if="cloudTrip && member.claimedBy" class="mt-1 flex items-center gap-1 text-xs text-mute">
              <img v-if="account(member.claimedBy)?.photoURL" :src="account(member.claimedBy).photoURL" alt="" referrerpolicy="no-referrer" class="w-5 h-5 rounded-full" />
              <span class="break-words">{{ account(member.claimedBy)?.displayName || member.claimedBy }}</span>
            </p>
          </div>
          <div class="flex shrink-0 flex-wrap items-center justify-end gap-1">
            <template v-if="cloudTrip && user">
              <button v-if="!member.claimedBy && !myClaimId" :disabled="claimBusy" type="button" class="btn btn-text min-h-11 text-sm" @click="$emit('claim', member.id)">{{ t('claimMember') }}</button>
              <button v-else-if="member.claimedBy === user.uid" :disabled="claimBusy" class="btn btn-text text-sm" @click="$emit('unclaim', user.uid)">{{ t('unclaimMember') }}</button>
              <button v-else-if="member.claimedBy && role === 'owner'" :disabled="claimBusy" class="btn btn-text text-xs text-danger" @click="clearing = member">{{ t('clearClaim') }}</button>
            </template>
            <button v-if="!readOnly"
              @click="$emit('remove-member', member)"
              :aria-label="t('removeSplitMember').replace('{name}', member.name)"
              class="btn btn-text min-h-11 min-w-11 p-1 text-mute"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    <ConfirmDialog v-if="clearing" :open="true" :title="t('clearClaim')" :message="t('clearClaimConfirm').replace('{name}', clearing.name)" :t="t" @cancel="clearing = null" @confirm="clearClaim" />
  </div>
</template>

<script setup>
import { defineAsyncComponent, ref } from 'vue'
import MemberCircle from './MemberCircle.vue'
const ConfirmDialog = defineAsyncComponent(() => import('./ConfirmDialog.vue'))
const props = defineProps({ readOnly: Boolean, members: Array, newMember: String, t: Function, mobile: Boolean,
  cloudTrip: Boolean, user: Object, role: String, myClaimId: String, claimBusy: Boolean,
  people: { type: Array, default: () => [] } })
const emit = defineEmits(['update:newMember', 'add-member', 'remove-member', 'claim', 'unclaim'])
const clearing = ref(null)
const account = uid => props.people.find(person => person.uid === uid)
function onAddEnter(event) {
  // 注音選字的 Enter 還在組字，不能當成新增成員（重新設計 3/4）。
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  emit('add-member')
}
function clearClaim() {
  const member = props.members.find(member => member.id === clearing.value?.id)
  if (props.cloudTrip && props.role === 'owner' && member?.claimedBy) emit('unclaim', member.claimedBy)
  clearing.value = null
}
</script>
