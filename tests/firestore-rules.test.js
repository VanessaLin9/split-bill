import { describe, expect, it } from 'vitest'
import rules from '../firestore.rules?raw'

describe('owner-only rules sanity (not an authorization emulator test)', () => {
  it('checks auth, immutable ownership, parent ownership, private profiles and default deny', () => {
    for (const check of ['request.auth != null', 'request.resource.data.ownerUid == request.auth.uid',
      'resource.data.ownerUid == request.auth.uid', 'request.resource.data.ownerUid == resource.data.ownerUid',
      'function ownsTrip(tripId)', 'function ownsTripAfter(tripId)',
      'get(/databases/$(database)/documents/trips/$(tripId)).data.ownerUid == request.auth.uid',
      'getAfter(/databases/$(database)/documents/trips/$(tripId)).data.ownerUid == request.auth.uid',
      'match /users/{uid}', 'allow read, write: if signedIn() && request.auth.uid == uid;',
      'request.auth.uid == uid', 'match /members/{memberId}', 'match /expenses/{expenseId}',
      'match /{document=**}', 'allow read, write: if false;']) expect(rules).toContain(check)
    for (const name of ['members/{memberId}', 'expenses/{expenseId}']) {
      expect(rules).toContain(`match /${name} {
        allow read, delete: if ownsTrip(tripId);
        allow create, update: if ownsTripAfter(tripId);
      }`)
    }
    expect(rules).toContain('allow create: if signedIn() && request.resource.data.ownerUid == request.auth.uid;')
    expect(rules).toContain('allow read, delete: if signedIn() && resource.data.ownerUid == request.auth.uid;')
    expect(rules).toContain(`allow update: if signedIn() && resource.data.ownerUid == request.auth.uid
        && request.resource.data.ownerUid == resource.data.ownerUid;`)
  })
})
