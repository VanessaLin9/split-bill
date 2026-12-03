import { vi } from 'vitest'
import { createCloudStore } from '../../src/lib/cloudStore'

export function setup() {
  const batches = [], events = [], documents = new Map(), listeners = new Map()
  const doc = (...args) => args.filter(a => typeof a === 'string').join('/')
  const snap = value => ({ exists: () => value !== undefined, data: () => value, metadata: {} })
  const f = { Timestamp: { fromMillis: milliseconds => ({ toMillis: () => milliseconds }) }, doc, collection: doc, where: vi.fn((...args) => args), query: (...args) => args,
    orderBy: (...args) => args, serverTimestamp: () => ({ serverTimestamp: true }),
    arrayUnion: uid => ({ union: uid }), arrayRemove: uid => ({ remove: uid }), deleteField: () => ({ delete: true }),
    getDoc: vi.fn(async path => snap(documents.get(path))),
    getDocs: vi.fn(async request => {
      const [path, filter] = Array.isArray(request) ? request : [request]
      return { docs: [...documents].filter(([key, value]) => key.startsWith(path + '/') && key.split('/').length === path.split('/').length + 1
        && (!filter || value[filter[0]] === filter[2]))
        .map(([key, value]) => ({ id: key.split('/').pop(), data: () => value })) }
    }),
    setDoc: vi.fn().mockResolvedValue(), updateDoc: vi.fn().mockResolvedValue(),
    deleteDoc: vi.fn(async path => { events.push(['delete', path]) }),
    onSnapshot: vi.fn((path, options, cb, err) => { listeners.set(JSON.stringify(path), { cb, err, options }); return vi.fn(() => listeners.delete(JSON.stringify(path))) }),
    writeBatch: () => {
      const ops = [], batch = { commit: vi.fn(async () => { batches.push(ops); events.push(...ops) }) }
      for (const method of ['set', 'update', 'delete']) batch[method] = (...args) => ops.push([method, ...args])
      return batch
    },
  }
  f.getDocFromServer = f.getDoc
  f.getDocsFromServer = f.getDocs
  return { store: createCloudStore(async () => ({ db: {}, firestore: f })), f, batches, events, documents, listeners, snap }
}
