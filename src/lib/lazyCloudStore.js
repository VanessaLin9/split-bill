// Keep collaboration operations and Firebase out of the initial local-mode bundle.
let module
const load = () => module ||= import('./cloudStore').then(value => value.cloudStore)
export const lazyCloudStore = new Proxy({}, {
  get(_, method) {
    if (String(method).startsWith('subscribe')) return (...args) => {
      let closed = false, unsubscribe
      void load().then(store => { if (!closed) unsubscribe = store[method](...args) })
        .catch(error => { if (!closed) args.at(-1)?.(error) })
      return () => { closed = true; unsubscribe?.() }
    }
    return (...args) => load().then(store => store[method](...args))
  },
})
