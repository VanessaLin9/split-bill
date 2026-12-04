import { describe, expect, it } from 'vitest'
import stage1 from '../firestore.rules.stage1?raw'
import rules from '../firestore.rules?raw'

describe('collaboration rules sanity (actual authorization is tested by the emulator)', () => {
  it('keeps ownership, membership, role and join proof boundaries', () => {
    for (const text of ['function isOwner(t)', 'function isMember(t)', 'function isEditor(t)',
      'function inviteUsable(inv)', 'function inviteExpiryOk(d)', 'inv.expiresAt > request.time',
      'function isJoin(tripId)', 'function isLeave()', 'function isOwnerUpdate()', 'function isEditorUpdate()',
      'after.ownerUid == resource.data.ownerUid', 'after.ownerUid in after.memberUids',
      "!(after.ownerUid in after.get('roles', {}))", "after.get('roles', {}).values().hasOnly(['editor', 'viewer'])",
      '.hasOnly([\'name\', \'baseCurrency\', \'currencies\', \'fxRates\', \'updatedAt\', \'schemaVersion\', \'createdAt\'])',
      'after.roles[uid] == joinedRole(tripId, uid)', 'joinProof(tripId, uid)', 'existsAfter(',
      'request.resource.data.memberUids == [request.auth.uid]', 'allow read: if active() && isMember(resource.data);',
      'allow get: if active();', 'allow list: if ownsTrip(tripId)',
      'resource.data.createdBy == request.auth.uid', 'request.resource.data.createdBy == request.auth.uid',
      "hasOnly(['revoked'])", 'match /claims/{uid}', 'function isClaim(tripId, memberId)',
      'function isUnclaim(tripId, memberId)', 'function isOwnerClear(tripId, memberId)',
      'function claimUnchanged()', "hasOnly(['claimedBy'])", "hasOnly(['memberId', 'claimedAt'])",
      'request.auth.uid == uid && readsTrip(tripId)', 'claimUnchanged())',
      'isClaim(tripId, memberId) || isUnclaim(tripId, memberId) || isOwnerClear(tripId, memberId)',
      "hasOnly(['displayName', 'photoURL', 'joinedAt'])", "hasOnly(['token', 'joinedAt'])",
      "hasOnly(['role', 'revoked', 'tripName', 'createdAt', 'createdBy', 'expiresAt'])",
      'allow create, update: if writesTripAfter(tripId);', 'allow delete: if writesTrip(tripId);',
      'match /users/{uid}', 'match /{document=**}', 'allow read, write: if false;']) expect(rules).toContain(text)
  })
})

it('keeps stage1 as the pre-quota rollout rules and final access boundaries intact', () => {
  expect(stage1).toContain('function active() { return signedIn(); }')
  expect(stage1).not.toContain('match /tripQuota/{uid}')
  expect(rules).toContain('function maxOwnedCloudTrips() { return 10; }')
  expect(rules).toContain('match /tripQuota/{uid}')
  for (const text of ['function isAdmin()', 'function approved()', 'match /access/{uid}', 'allow list: if isAdmin();',
    'request.resource.data.requestedAt == request.time', "hasOnly(['status', 'decidedAt', 'decidedBy'])",
    'allow read, write: if active() && request.auth.uid == uid;']) expect(rules).toContain(text)
})
