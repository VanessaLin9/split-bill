const env = import.meta.env
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  ...(env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ? { storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET } : {}),
  ...(env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ? { messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID } : {}),
}
export const isFirebaseConfigured = ['apiKey', 'authDomain', 'projectId', 'appId']
  .every(key => typeof firebaseConfig[key] === 'string' && firebaseConfig[key].trim().length > 0)

let instance
export function getFirebase() {
  if (!isFirebaseConfigured) return Promise.resolve(null)
  if (!instance) instance = Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/firestore'),
  ]).then(([apps, authSdk, firestore]) => {
    const app = apps.getApps().length ? apps.getApp() : apps.initializeApp(firebaseConfig)
    const auth = authSdk.getAuth(app)
    const db = firestore.initializeFirestore(app, {
      localCache: firestore.persistentLocalCache({ tabManager: firestore.persistentMultipleTabManager() }),
    })
    return { app, auth, db, authSdk, firestore }
  }).catch(error => { instance = undefined; throw error })
  return instance
}
