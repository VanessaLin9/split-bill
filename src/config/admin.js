// UI hint only. Firestore rules independently enforce the verified account.
export const ADMIN_EMAIL = 'vanessa7591@gmail.com'
export const isAdminUser = user => !!user?.emailVerified && user.email === ADMIN_EMAIL
