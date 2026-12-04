import { computed, ref } from 'vue'

export function cloudSyncState(user) {
  const claimRows = ref([])
  const claims = computed(() => Object.fromEntries(claimRows.value.filter(member => member.claimedBy)
    .map(member => [member.claimedBy, member.id])))
  const myClaimId = computed(() => claims.value[user?.value?.uid] || '')
  return {
    claimRows, claims, myClaimId, quotaCount: ref(0),
    trips: ref([]), activeId: ref(''), status: ref('local'), error: ref(''), dialog: ref(null), busy: ref(false),
    role: ref('owner'), people: ref([]), tripDoc: ref(null), banner: ref(''), join: ref(null), removedTrip: ref(null),
  }
}
