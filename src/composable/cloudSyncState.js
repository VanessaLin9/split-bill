import { ref } from 'vue'

export function cloudSyncState() {
  return {
    trips: ref([]), activeId: ref(''), status: ref('local'), error: ref(''), dialog: ref(null), busy: ref(false),
    role: ref('owner'), people: ref([]), tripDoc: ref(null), banner: ref(''), join: ref(null),
  }
}
