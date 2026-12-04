// Firestore rules authorization tests (run in the Firebase Emulator; needs Java 11+).
// Run from repo root:  npm run test:rules   (no Firebase login or project needed). Not part of `npm test`.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, setDoc, getDoc, getDocs, collection, writeBatch, updateDoc, deleteDoc, query, where, arrayUnion, arrayRemove, deleteField, Timestamp, serverTimestamp } from 'firebase/firestore'
import assert from 'node:assert'
const env = await initializeTestEnvironment({ projectId: 'demo-split-bill', firestore: { host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1', port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8085), rules: readFileSync(new URL('../../' + (process.env.RULES_FILE || 'firestore.rules'), import.meta.url),'utf8') } })
let pass = 0
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok  ', name) } catch (e) { console.log('FAIL', name, e.message.slice(0,300)); process.exitCode = 1 } }
const db = uid => env.authenticatedContext(uid, { email:`${uid}@example.com`, email_verified:true }).firestore()
const [alice, bob, carol, dave, eve, zed, fay, g1, g2, g3, g4, g5, g6] = ['alice','bob','carol','dave','eve','zed','fay','g1','g2','g3','g4','g5','g6'].map(db)
await env.withSecurityRulesDisabled(async context => {
  const seed = context.firestore()
  for (const uid of ['alice','bob','carol','dave','eve','zed','fay','g1','g2','g3','g4','g5','g6']) await setDoc(doc(seed,'access',uid), { status:'approved' })
})
const stage1 = process.env.RULES_FILE === 'firestore.rules.stage1'
const admin = env.authenticatedContext('admin', { email:'vanessa7591@gmail.com', email_verified:true }).firestore()
const anon = env.unauthenticatedContext().firestore()
const T = 't1', TOKEN = 'tok_'.padEnd(30,'a'), VTOKEN = 'vtok_'.padEnd(30,'b'), BAD = 'zzz_'.padEnd(30,'z')
const tripData = uid => ({ ownerUid: uid, memberUids: [uid], name: 'x', schemaVersion: 3 })
const createWithQuota = async (ctx, uid, id, data = tripData(uid)) => {
  const b = writeBatch(ctx)
  b.set(doc(ctx, 'trips', id), data)
  if (!stage1) {
    const quota = await getDoc(doc(ctx, 'tripQuota', uid))
    b.set(doc(ctx, 'tripQuota', uid), { count: (quota.data()?.count || 0) + 1, lastCreatedTripId: id })
  }
  return b.commit()
}
// Joining = one batch: joins/{uid} + people/{uid} + trip update
const join = (ctx, uid, token, role, tripId = T) => {
  const b = writeBatch(ctx)
  b.set(doc(ctx,'trips',tripId,'joins',uid), { token, joinedAt: 'now' })
  b.set(doc(ctx,'trips',tripId,'people',uid), { displayName: uid, photoURL: '', joinedAt: 'now' })
  b.update(doc(ctx,'trips',tripId), { memberUids: arrayUnion(uid), [`roles.${uid}`]: role })
  return b.commit()
}

// Access policy tests run in BOTH stages; only trip/user gating changes in stage 1.
const applicant = (uid, claims = {}) => env.authenticatedContext(uid, { email:`${uid}@example.com`, email_verified:true, ...claims }).firestore()
const application = uid => ({ status:'pending', displayName:uid, email:`${uid}@example.com`, photoURL:'', requestedAt:serverTimestamp() })
const decision = status => ({ status, decidedAt:serverTimestamp(), decidedBy:'admin' })
await t('access: verified users can request only their own pending record with authentic profile fields', async () => {
  const c = applicant('applicant'), ref = doc(c,'access','applicant')
  await assertSucceeds(getDoc(ref)) // absent own record is readable
  await assertFails(setDoc(ref, { ...application('applicant'), status:'approved' }))
  await assertFails(setDoc(ref, { ...application('applicant'), email:'someone@example.com' }))
  await assertFails(setDoc(ref, { ...application('applicant'), displayName:12 }))
  await assertFails(setDoc(ref, { ...application('applicant'), photoURL:null }))
  await assertFails(setDoc(ref, { ...application('applicant'), requestedAt:Timestamp.fromMillis(0) }))
  await assertFails(setDoc(ref, { ...application('applicant'), decidedBy:'applicant' }))
  await assertFails(setDoc(doc(c,'access','other'), application('applicant')))
  const unverified = applicant('unverified', { email_verified:false })
  await assertFails(setDoc(doc(unverified,'access','unverified'), application('unverified')))
  await assertFails(setDoc(doc(anon,'access','anonymous'), application('anonymous')))
  await assertSucceeds(setDoc(ref, application('applicant')))
  await assertFails(setDoc(ref, application('applicant'))) // no re-apply/overwrite
  await assertFails(updateDoc(ref, { status:'approved' }))
  await assertFails(deleteDoc(ref))
  await assertFails(getDoc(doc(applicant('other'),'access','applicant')))
  await assertFails(getDocs(collection(c,'access')))
  await assertFails(getDoc(doc(anon,'access','applicant')))
})
await t('access: only verified admin lists and decides; profile immutable, no deletes', async () => {
  await assertSucceeds(getDocs(collection(admin,'access')))
  await assertSucceeds(getDoc(doc(admin,'access','applicant')))
  for (const status of ['approved','rejected','suspended','pending']) await assertSucceeds(updateDoc(doc(admin,'access','applicant'), decision(status)))
  await assertFails(updateDoc(doc(admin,'access','applicant'), { ...decision('approved'), email:'edited@example.com' }))
  await assertFails(updateDoc(doc(admin,'access','applicant'), { ...decision('approved'), decidedBy:'fake' }))
  await assertFails(updateDoc(doc(admin,'access','applicant'), decision('invalid')))
  await assertFails(deleteDoc(doc(admin,'access','applicant')))
  for (const claims of [{email:'vanessa7591@gmail.com',email_verified:false}, {email:'other@example.com',email_verified:true}]) {
    const fake = env.authenticatedContext('fake-admin', claims).firestore()
    await assertFails(getDocs(collection(fake,'access')))
    await assertFails(updateDoc(doc(fake,'access','applicant'), { status:'approved', decidedBy:'fake-admin' }))
    if (!stage1) await assertFails(setDoc(doc(fake,'trips','fake-admin'), tripData('fake-admin')))
  }
})
await t('access: final blocks all unapproved cloud data; stage1 preserves trip access', async () => {
  const token = 'gate_'.padEnd(30,'g'), target = 'gate-invite-host'
  await env.withSecurityRulesDisabled(async context => {
    const seed = context.firestore()
    await setDoc(doc(seed,'trips',target), tripData('gate-host'))
    await setDoc(doc(seed,'trips',target,'invites',token), {role:'editor',revoked:false,createdBy:'gate-host'})
  })
  for (const status of ['none','pending','rejected','suspended']) {
    const uid = `gate-${status}`, c = applicant(uid), id = uid, token = 'gate_'.padEnd(30,'g')
    await env.withSecurityRulesDisabled(async context => {
      const seed = context.firestore()
      if (status !== 'none') await setDoc(doc(seed,'access',uid), { ...application(uid), requestedAt:Timestamp.now(), status })
      await setDoc(doc(seed,'users',uid), { displayName:uid })
      await setDoc(doc(seed,'trips',id), tripData(uid))
      for (const name of ['members','expenses','people','invites','claims','joins']) {
        await setDoc(doc(seed,'trips',id,name,name === 'invites' ? token : uid),
          name === 'invites' ? { role:'editor', revoked:false, createdBy:uid } : { name:'x', memberId:uid, token })
      }
    })
    const allowed = stage1 ? assertSucceeds : assertFails
    await allowed(getDoc(doc(c,'trips',id)))
    await allowed(getDocs(query(collection(c,'trips'), where('memberUids','array-contains',uid))))
    await allowed(setDoc(doc(c,'trips',id+'-new'), tripData(uid)))
    await allowed(updateDoc(doc(c,'trips',id), {name:'changed'}))
    await allowed(getDoc(doc(c,'users',uid)))
    await allowed(setDoc(doc(c,'users',uid), {displayName:'changed'}))
    for (const name of ['members','expenses','people','invites','claims','joins']) {
      const ref = doc(c,'trips',id,name,name === 'invites' ? token : uid)
      await allowed(getDoc(ref))
      if (!stage1) {
        await assertFails(updateDoc(ref, { name:'denied' }))
        await assertFails(deleteDoc(ref))
      }
    }
    await allowed(setDoc(doc(c,'trips',id,'expenses','new'), {amount:1}))
    await allowed(join(c, uid, token, 'editor', target))
    if (!stage1) {
      await assertFails(deleteDoc(doc(c,'trips',id)))
      await assertFails(setDoc(doc(c,'trips',id,'members','new'), {name:'new'}))
      await assertFails(setDoc(doc(c,'trips',id,'people',uid), {displayName:uid,photoURL:'',joinedAt:'n'}))
      await assertFails(setDoc(doc(c,'trips',id,'invites','new_'.padEnd(30,'n')), {role:'editor',revoked:false,createdBy:uid}))
      await assertFails(setDoc(doc(c,'trips',id,'claims','new'), {memberId:uid,claimedAt:'n'}))
      await assertFails(setDoc(doc(c,'trips',id,'joins','new'), {token,joinedAt:'n'}))
    }
    // Rejected and suspended users cannot apply again, even in stage 1.
    if (status !== 'none') await assertFails(setDoc(doc(c,'access',uid), application(uid)))
  }
  await assertFails(getDoc(doc(anon,'trips','gate-none')))
  await assertFails(setDoc(doc(anon,'trips','anonymous'), tripData('anonymous')))
  await assertFails(getDoc(doc(anon,'users','gate-none')))
  await assertFails(setDoc(doc(anon,'users','anonymous'), {displayName:'anonymous'}))
  for (const name of ['members','expenses','people','invites','claims','joins']) {
    const ref = doc(anon,'trips','gate-none',name,name === 'invites' ? token : 'gate-none')
    await assertFails(getDoc(ref))
    await assertFails(setDoc(ref, {name:'anonymous'}))
  }
})
await t('access: admin without access record and approved accounts keep normal trip semantics', async () => {
  await assertSucceeds(setDoc(doc(admin,'trips','admin-own'), tripData('admin')))
  await assertSucceeds(setDoc(doc(admin,'trips','admin-own','expenses','e'), {amount:1}))
  await assertSucceeds(getDoc(doc(admin,'trips','admin-own')))
  await assertSucceeds(setDoc(doc(admin,'users','admin'), {displayName:'Admin'}))
  await assertFails(getDoc(doc(admin,'trips','gate-none'))) // no membership bypass
  const c = applicant('gate-pending')
  await assertSucceeds(updateDoc(doc(admin,'access','gate-pending'), decision('approved')))
  await assertSucceeds(getDoc(doc(c,'trips','gate-pending')))
  await assertSucceeds(updateDoc(doc(c,'trips','gate-pending'), { name:'approved' }))
  await assertSucceeds(setDoc(doc(c,'trips','gate-pending','expenses','approved'), {amount:1}))
})
await t('access: suspension isolates one shared member and restore returns access', async () => {
  const a = applicant('shared-owner'), b = applicant('shared-editor'), id = 'access-shared'
  await env.withSecurityRulesDisabled(async context => {
    const seed = context.firestore()
    for (const uid of ['shared-owner','shared-editor']) await setDoc(doc(seed,'access',uid), {status:'approved'})
    await setDoc(doc(seed,'trips',id), { ...tripData('shared-owner'), memberUids:['shared-owner','shared-editor'], roles:{'shared-editor':'editor'} })
  })
  await assertSucceeds(getDoc(doc(b,'trips',id)))
  await assertSucceeds(updateDoc(doc(admin,'access','shared-editor'), decision('suspended')))
  await (stage1 ? assertSucceeds : assertFails)(getDoc(doc(b,'trips',id)))
  await (stage1 ? assertSucceeds : assertFails)(setDoc(doc(b,'trips',id,'expenses','suspended'), {amount:1}))
  await assertSucceeds(getDoc(doc(a,'trips',id)))
  await assertSucceeds(setDoc(doc(a,'trips',id,'expenses','owner'), {amount:1}))
  await assertSucceeds(updateDoc(doc(admin,'access','shared-editor'), decision('approved')))
  await assertSucceeds(getDoc(doc(b,'trips',id)))
  await assertSucceeds(setDoc(doc(b,'trips',id,'expenses','restored'), {amount:1}))
})

await t('owner creates trip + people + subdocs in one batch', async () => {
  const b = writeBatch(alice); b.set(doc(alice,'trips',T), tripData('alice'))
  if (!stage1) b.set(doc(alice,'tripQuota','alice'), { count:1, lastCreatedTripId:T })
  b.set(doc(alice,'trips',T,'people','alice'), { displayName:'A', photoURL:'', joinedAt:'n' })
  for (let i=0;i<20;i++) b.set(doc(alice,'trips',T,'members','m'+i), {name:'n'+i, order:i})
  for (let i=0;i<300;i++) b.set(doc(alice,'trips',T,'expenses','e'+i), {amount:i})
  await assertSucceeds(b.commit())
})
await t('Phase 2 style trip (no roles) is readable/writable by owner only', async () => {
  await assertSucceeds(createWithQuota(alice, 'alice', 'old', { ownerUid:'alice', memberUids:['alice'], name:'old' }))
  await assertSucceeds(setDoc(doc(alice,'trips','old','expenses','e'), {a:1}))
  await assertSucceeds(updateDoc(doc(alice,'trips','old'), {name:'old2'}))
  await assertFails(getDoc(doc(bob,'trips','old')))
  await assertFails(join(bob,'bob',TOKEN,'editor','old'))
})
await t('trip create must be self-owned with only self as member', async () => {
  await assertFails(setDoc(doc(bob,'trips','c1'), { ownerUid:'alice', memberUids:['alice'] }))
  await assertFails(setDoc(doc(bob,'trips','c2'), { ownerUid:'bob', memberUids:['bob','alice'], roles:{} }))
  await assertFails(setDoc(doc(bob,'trips','c3'), { ownerUid:'bob', memberUids:['bob'], roles:{bob:'owner'} }))
  await assertFails(setDoc(doc(bob,'trips','c4'), { ownerUid:'bob', memberUids:['bob'], roles:{alice:'editor'} }))
  await assertSucceeds(createWithQuota(bob, 'bob', 'c5'))
})
await t('only owner creates/lists invites; others cannot', async () => {
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites',TOKEN), { role:'editor', revoked:false, tripName:'x', createdAt:'n', createdBy:'alice' }))
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites',VTOKEN), { role:'viewer', revoked:false, createdAt:'n', createdBy:'alice' }))
  await assertFails(setDoc(doc(bob,'trips',T,'invites','bobtoken'.padEnd(30,'x')), { role:'editor', revoked:false, createdAt:'n', createdBy:'bob' }))
  await assertFails(setDoc(doc(alice,'trips',T,'invites','short'), { role:'editor', revoked:false }))
  await assertFails(setDoc(doc(alice,'trips',T,'invites','owner_role_'.padEnd(30,'x')), { role:'owner', revoked:false }))
  await assertSucceeds(getDocs(collection(alice,'trips',T,'invites')))
  await assertFails(getDocs(collection(bob,'trips',T,'invites')))
  await assertFails(getDoc(doc(anon,'trips',T,'invites',TOKEN)))
  await assertSucceeds(getDoc(doc(bob,'trips',T,'invites',TOKEN)))
})
await t('non-member cannot read the trip before joining', async () => {
  await assertFails(getDoc(doc(bob,'trips',T)))
  await assertFails(getDocs(collection(bob,'trips',T,'expenses')))
})
await t('join with valid editor token succeeds and gives editor role', async () => {
  await assertSucceeds(join(bob,'bob',TOKEN,'editor'))
  const s = await assertSucceeds(getDoc(doc(bob,'trips',T))); assert.deepEqual(s.data().roles, { bob:'editor' }); assert.deepEqual(s.data().memberUids, ['alice','bob'])
})
await t('join with viewer token gives viewer; role must match invite', async () => {
  await assertFails(join(carol,'carol',VTOKEN,'editor'))
  await assertSucceeds(join(carol,'carol',VTOKEN,'viewer'))
})
await t('join fails with wrong token / unknown token / other person uid / owner role', async () => {
  await assertFails(join(dave,'dave',BAD,'editor'))
  await assertFails(join(dave,'dave',TOKEN,'owner'))
  await assertFails(join(dave,'dave',TOKEN,'viewer')) // role must equal invite role (editor)
  const b = writeBatch(dave); b.set(doc(dave,'trips',T,'joins','eve'), {token:TOKEN, joinedAt:'n'}); await assertFails(b.commit())
})
await t('join without joins proof (direct trip update) denied', async () => {
  await assertFails(updateDoc(doc(dave,'trips',T), { memberUids: arrayUnion('dave'), 'roles.dave':'editor' }))
})
await t('join cannot smuggle extra changes (name / ownerUid / second uid)', async () => {
  for (const extra of [{ name:'pwn' }, { ownerUid:'dave' }, { 'roles.eve':'editor' }]) {
    const b = writeBatch(dave)
    b.set(doc(dave,'trips',T,'joins','dave'), { token:TOKEN, joinedAt:'n' })
    b.update(doc(dave,'trips',T), { memberUids: arrayUnion('dave'), 'roles.dave':'editor', ...extra })
    await assertFails(b.commit())
  }
  const b = writeBatch(dave); b.set(doc(dave,'trips',T,'joins','dave'), { token:TOKEN, joinedAt:'n' })
  b.update(doc(dave,'trips',T), { memberUids: arrayUnion('dave','eve'), 'roles.dave':'editor' }); await assertFails(b.commit())
})
await t('existing member cannot re-join to change role', async () => {
  await assertFails(join(bob,'bob',VTOKEN,'viewer'))
  await assertFails(join(carol,'carol',TOKEN,'editor'))
})
await t('members read trip, subcollections, people and lists via array-contains', async () => {
  for (const c of [bob, carol]) {
    await assertSucceeds(getDoc(doc(c,'trips',T)))
    await assertSucceeds(getDocs(collection(c,'trips',T,'expenses')))
    await assertSucceeds(getDocs(collection(c,'trips',T,'members')))
    await assertSucceeds(getDocs(collection(c,'trips',T,'people')))
  }
  const s = await assertSucceeds(getDocs(query(collection(bob,'trips'), where('memberUids','array-contains','bob')))); assert.equal(s.size,2) // own c5 + shared T
  await assertFails(getDocs(collection(bob,'trips')))
  await assertFails(getDocs(query(collection(bob,'trips'), where('memberUids','array-contains','alice'))))
})
await t('editor writes/deletes expenses + members; viewer cannot', async () => {
  await assertSucceeds(setDoc(doc(bob,'trips',T,'expenses','by-bob'), {amount:1}))
  await assertSucceeds(setDoc(doc(bob,'trips',T,'members','mb'), {name:'z', order:99}))
  await assertSucceeds(deleteDoc(doc(bob,'trips',T,'expenses','by-bob')))
  const b = writeBatch(bob); for (let i=0;i<200;i++) b.set(doc(bob,'trips',T,'expenses','bb'+i), {amount:i}); b.update(doc(bob,'trips',T), {updatedAt:'x'}); await assertSucceeds(b.commit())
  await assertFails(setDoc(doc(carol,'trips',T,'expenses','by-carol'), {amount:1}))
  await assertFails(setDoc(doc(carol,'trips',T,'members','mc'), {name:'z'}))
  await assertFails(deleteDoc(doc(carol,'trips',T,'expenses','e1')))
  await assertFails(updateDoc(doc(carol,'trips',T,'expenses','e1'), {amount:5}))
  await assertFails(setDoc(doc(dave,'trips',T,'expenses','by-dave'), {amount:1}))
})
await t('editor may edit trip details but not ownership/members/roles', async () => {
  await assertSucceeds(updateDoc(doc(bob,'trips',T), { name:'renamed', fxRates:{USD:{rate:30}} }))
  await assertFails(updateDoc(doc(bob,'trips',T), { ownerUid:'bob' }))
  await assertFails(updateDoc(doc(bob,'trips',T), { 'roles.bob':'owner' }))
  await assertFails(updateDoc(doc(bob,'trips',T), { 'roles.carol':'editor' }))
  await assertFails(updateDoc(doc(bob,'trips',T), { memberUids: arrayUnion('eve') }))
  await assertFails(updateDoc(doc(bob,'trips',T), { 'roles.alice':'viewer' }))
  await assertFails(deleteDoc(doc(bob,'trips',T)))
})
await t('viewer cannot change anything on the trip doc or escalate', async () => {
  await assertFails(updateDoc(doc(carol,'trips',T), { name:'x' }))
  await assertFails(updateDoc(doc(carol,'trips',T), { 'roles.carol':'editor' }))
  await assertFails(updateDoc(doc(carol,'trips',T), { 'roles.carol':'owner' }))
  await assertFails(updateDoc(doc(carol,'trips',T), { ownerUid:'carol' }))
  await assertFails(deleteDoc(doc(carol,'trips',T)))
})
await t('editor/viewer cannot revoke/delete the owner\'s invites; viewer cannot create; editor cannot list all', async () => {
  await assertFails(updateDoc(doc(bob,'trips',T,'invites',TOKEN), { revoked:true }))
  await assertFails(deleteDoc(doc(bob,'trips',T,'invites',TOKEN)))
  await assertFails(setDoc(doc(carol,'trips',T,'invites','mine_'.padEnd(30,'q')), { role:'editor', revoked:false }))
  await assertFails(getDocs(collection(bob,'trips',T,'invites')))
})
await t('editor creates editor/viewer links (own createdBy only), lists/revokes only own, never owner role', async () => {
  const mk = (token, extra) => ({ role:'editor', revoked:false, tripName:'x', createdAt:'n', createdBy:'bob', ...extra })
  const E1 = 'ed1_'.padEnd(30,'e'), E2 = 'ed2_'.padEnd(30,'e')
  await assertSucceeds(setDoc(doc(bob,'trips',T,'invites',E1), mk(E1)))
  await assertSucceeds(setDoc(doc(bob,'trips',T,'invites',E2), mk(E2, { role:'viewer' })))
  await assertFails(setDoc(doc(bob,'trips',T,'invites','ed3_'.padEnd(30,'e')), mk(0, { role:'owner' })))
  await assertFails(setDoc(doc(bob,'trips',T,'invites','ed4_'.padEnd(30,'e')), mk(0, { createdBy:'alice' })))
  await assertFails(setDoc(doc(bob,'trips',T,'invites','ed5_'.padEnd(30,'e')), mk(0, { revoked:true })))
  await assertFails(setDoc(doc(bob,'trips',T,'invites','ed6_'.padEnd(30,'e')), mk(0, { extra:1 })))
  await assertFails(setDoc(doc(carol,'trips',T,'invites','ed7_'.padEnd(30,'e')), mk(0, { createdBy:'carol' }))) // viewer
  await assertFails(setDoc(doc(eve,'trips',T,'invites','ed8_'.padEnd(30,'e')), mk(0, { createdBy:'eve' }))) // stranger
  const own = await assertSucceeds(getDocs(query(collection(bob,'trips',T,'invites'), where('createdBy','==','bob')))); assert.equal(own.size,2)
  await assertFails(getDocs(query(collection(bob,'trips',T,'invites'), where('createdBy','==','alice'))))
  await assertFails(getDocs(collection(bob,'trips',T,'invites')))
  await assertSucceeds(updateDoc(doc(bob,'trips',T,'invites',E2), { revoked:true }))
  await assertFails(updateDoc(doc(bob,'trips',T,'invites',E1), { revoked:true, role:'viewer' })) // cannot touch other fields
  await assertFails(updateDoc(doc(bob,'trips',T,'invites',E2), { revoked:false }))
  await assertFails(updateDoc(doc(bob,'trips',T,'invites',TOKEN), { revoked:true })) // alice's link
  await assertFails(deleteDoc(doc(bob,'trips',T,'invites',E1)))
  await assertSucceeds(updateDoc(doc(alice,'trips',T,'invites',E1), { revoked:true })) // owner revokes anyone's
  await assertSucceeds(getDocs(collection(alice,'trips',T,'invites')))
  // a link made by an editor really works for joining, and grants only its role
  await assertSucceeds(setDoc(doc(bob,'trips',T,'invites','ed9_'.padEnd(30,'e')), mk(0, { role:'viewer' })))
  await assertSucceeds(join(fay,'fay','ed9_'.padEnd(30,'e'),'viewer'))
  await assertFails(join(dave,'dave','ed9_'.padEnd(30,'e'),'editor'))
})
await t('invite expiry: expired links cannot be used to join (rules), no-limit / future / legacy links can', async () => {
  const mk = (extra) => ({ role:'editor', revoked:false, tripName:'x', createdAt:'n', createdBy:'alice', ...extra })
  const tok = n => (n+'_').padEnd(30,'x')
  const past = Timestamp.fromMillis(Date.now() - 60_000), future = Timestamp.fromMillis(Date.now() + 86_400_000)
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites',tok('exp')), mk({ expiresAt: past })))        // creator may mint any timestamp
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites',tok('fut')), mk({ expiresAt: future })))
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites',tok('nul')), mk({ expiresAt: null })))
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites',tok('leg')), mk({})))                          // legacy: no field
  await assertFails(setDoc(doc(alice,'trips',T,'invites',tok('str')), mk({ expiresAt: '2030-01-01' })))   // must be a timestamp or null
  await assertFails(setDoc(doc(bob,'trips',T,'invites',tok('bad')), mk({ createdBy:'bob', expiresAt: 'soon' })))
  await assertSucceeds(setDoc(doc(bob,'trips',T,'invites',tok('bob')), mk({ createdBy:'bob', expiresAt: future })))
  await assertFails(join(g1,'g1',tok('exp'),'editor'))   // expired
  await assertSucceeds(join(g2,'g2',tok('fut'),'editor'))
  await assertSucceeds(join(g3,'g3',tok('nul'),'editor'))
  await assertSucceeds(join(g4,'g4',tok('leg'),'editor'))
  await assertSucceeds(join(g5,'g5',tok('bob'),'editor'))
  // existing members are unaffected when a link expires/gets revoked later
  await assertSucceeds(updateDoc(doc(alice,'trips',T,'invites',tok('fut')), { expiresAt: past }))
  await assertSucceeds(setDoc(doc(g2,'trips',T,'expenses','still-ok'), {a:1}))
  await assertFails(join(g6,'g6',tok('fut'),'editor'))   // now expired
  // an editor cannot extend/alter an invite (only revoke their own)
  await assertFails(updateDoc(doc(bob,'trips',T,'invites',tok('bob')), { expiresAt: Timestamp.fromMillis(Date.now()+9e9) }))
  // direct joins doc with an expired token is denied too
  const b = writeBatch(g6); b.set(doc(g6,'trips',T,'joins','g6'), { token: tok('exp'), joinedAt:'n' }); await assertFails(b.commit())
})
await t('owner changes roles, promotes viewer to editor, demotes editor', async () => {
  await assertSucceeds(updateDoc(doc(alice,'trips',T), { 'roles.carol':'editor' }))
  await assertSucceeds(setDoc(doc(carol,'trips',T,'expenses','by-carol'), {amount:1}))
  await assertSucceeds(updateDoc(doc(alice,'trips',T), { 'roles.carol':'viewer' }))
  await assertFails(setDoc(doc(carol,'trips',T,'expenses','by-carol2'), {amount:1}))
})
await t('owner cannot demote self / change ownerUid / grant owner role / drop self from members', async () => {
  await assertFails(updateDoc(doc(alice,'trips',T), { 'roles.alice':'editor' })) // owner is never in roles
  await assertFails(updateDoc(doc(alice,'trips',T), { ownerUid:'bob' }))
  await assertFails(updateDoc(doc(alice,'trips',T), { 'roles.bob':'owner' }))
  await assertFails(updateDoc(doc(alice,'trips',T), { memberUids:['bob','carol'] }))
})
await t('plain member cannot remove another member', async () => {
  await assertFails(updateDoc(doc(bob,'trips',T), { memberUids:['alice','bob'], 'roles.carol': deleteField() }))
  await assertFails(deleteDoc(doc(bob,'trips',T,'people','carol')))
})
await t('revoked invite cannot be used to join; owner can revoke', async () => {
  await assertSucceeds(updateDoc(doc(alice,'trips',T,'invites',TOKEN), { revoked:true, role:'editor' }))
  await assertFails(join(dave,'dave',TOKEN,'editor'))
  await assertSucceeds(setDoc(doc(alice,'trips',T,'invites','new_'.padEnd(30,'n')), { role:'editor', revoked:false, createdAt:'n', createdBy:'alice' }))
  await assertSucceeds(join(dave,'dave','new_'.padEnd(30,'n'),'editor'))
})
await t('member leaves: only removes self; cannot remove others or change roles while leaving', async () => {
  await assertFails(updateDoc(doc(dave,'trips',T), { memberUids:['alice','bob','carol'], 'roles.dave': deleteField(), 'roles.bob':'viewer' }))
  await assertFails(updateDoc(doc(dave,'trips',T), { memberUids:['alice','carol','dave'], 'roles.bob': deleteField() }))
  const b = writeBatch(dave); b.update(doc(dave,'trips',T), { memberUids: arrayRemove('dave'), 'roles.dave': deleteField() })
  b.delete(doc(dave,'trips',T,'people','dave')); b.delete(doc(dave,'trips',T,'joins','dave')); await assertSucceeds(b.commit())
  await assertFails(getDoc(doc(dave,'trips',T)))
  await assertFails(setDoc(doc(dave,'trips',T,'expenses','x'), {a:1}))
})
await t('owner cannot leave via leave rule; owner removes a member (roles + memberUids + people + joins)', async () => {
  await assertFails(updateDoc(doc(alice,'trips',T), { memberUids:['bob','carol'], 'roles.alice': deleteField() }))
  const b = writeBatch(alice); b.update(doc(alice,'trips',T), { memberUids: arrayRemove('bob'), 'roles.bob': deleteField() })
  b.delete(doc(alice,'trips',T,'people','bob')); b.delete(doc(alice,'trips',T,'joins','bob')); await assertSucceeds(b.commit())
  await assertFails(getDoc(doc(bob,'trips',T)))
  await assertFails(setDoc(doc(bob,'trips',T,'expenses','x'), {a:1}))
})
await t('people docs: only self writes own; others and non-members cannot', async () => {
  await assertSucceeds(setDoc(doc(carol,'trips',T,'people','carol'), { displayName:'C2', photoURL:'', joinedAt:'n' }))
  await assertFails(setDoc(doc(carol,'trips',T,'people','alice'), { displayName:'hax', photoURL:'', joinedAt:'n' }))
  await assertFails(setDoc(doc(eve,'trips',T,'people','eve'), { displayName:'e', photoURL:'', joinedAt:'n' }))
  await assertFails(setDoc(doc(carol,'trips',T,'people','carol'), { displayName:'C', email:'x@y' }))
  await assertSucceeds(getDocs(collection(carol,'trips',T,'people')))
})
await t('joins docs: owner/self read; others no; no updates', async () => {
  await assertSucceeds(getDoc(doc(alice,'trips',T,'joins','carol')))
  await assertSucceeds(getDoc(doc(carol,'trips',T,'joins','carol')))
  await assertFails(getDoc(doc(eve,'trips',T,'joins','carol')))
  await assertFails(updateDoc(doc(carol,'trips',T,'joins','carol'), { token:VTOKEN }))
})
await t('unauthenticated and strangers denied everywhere', async () => {
  await assertFails(getDoc(doc(anon,'trips',T))); await assertFails(setDoc(doc(anon,'trips','z'), tripData('x')))
  await assertFails(getDoc(doc(eve,'trips',T))); await assertFails(getDocs(collection(eve,'trips',T,'members')))
  await assertFails(setDoc(doc(alice,'misc','x'), {a:1}))
  await assertSucceeds(setDoc(doc(alice,'users','alice'), {displayName:'A'})); await assertFails(getDoc(doc(bob,'users','alice')))
})
await t('claim a split member: own claim only, one per account, one account per member', async () => {
  const claim = (ctx, uid, memberId) => { const b = writeBatch(ctx)
    b.set(doc(ctx,'trips',T,'claims',uid), { memberId, claimedAt:'n' }); b.update(doc(ctx,'trips',T,'members',memberId), { claimedBy: uid }); return b.commit() }
  await assertSucceeds(claim(carol,'carol','m0'))                        // viewers may claim themselves
  await assertFails(claim(fay,'fay','m0'))                               // already claimed (fay is a viewer member via link)
  await assertFails(claim(carol,'carol','m1'))                           // second claim for the same account
  await assertFails(claim(alice,'alice','m0'))                           // member already claimed by someone else
  await assertFails(claim(fay,'carol','m1'))                             // cannot claim as someone else
  const forged = writeBatch(fay); forged.set(doc(fay,'trips',T,'claims','fay'), { memberId:'m2' }); forged.update(doc(fay,'trips',T,'members','m3'), { claimedBy:'fay' }); await assertFails(forged.commit())
  const noDoc = writeBatch(fay); noDoc.update(doc(fay,'trips',T,'members','m2'), { claimedBy:'fay' }); await assertFails(noDoc.commit()) // member field without claim doc
  const onlyDoc = writeBatch(fay); onlyDoc.set(doc(fay,'trips',T,'claims','fay'), { memberId:'m2', claimedAt:'n' }); await assertFails(onlyDoc.commit()) // claim doc without member field
  await assertFails(setDoc(doc(fay,'trips',T,'members','m2'), { name:'n2', order:2, claimedBy:'fay' })) // viewer cannot rewrite rows
  await assertFails(updateDoc(doc(zed,'trips',T,'members','m2'), { claimedBy:'zed' })) // stranger
  await assertSucceeds(claim(fay,'fay','m2'))
  const s = await getDoc(doc(alice,'trips',T,'members','m0')); assert.equal(s.data().claimedBy, 'carol')
  await assertSucceeds(getDoc(doc(carol,'trips',T,'claims','carol')))
  await assertSucceeds(getDocs(collection(fay,'trips',T,'claims')))
  await assertFails(getDocs(collection(zed,'trips',T,'claims')))
})
await t('claims cannot be forged or changed through normal member writes', async () => {
  await assertFails(updateDoc(doc(alice,'trips',T,'members','m3'), { claimedBy:'carol' }))        // owner cannot set someone else
  await assertFails(setDoc(doc(alice,'trips',T,'members','m3'), { name:'x', order:3, claimedBy:'alice' }, { merge:true })) // nor claim via row write
  await assertFails(setDoc(doc(alice,'trips',T,'members','mnew'), { name:'x', order:30, claimedBy:'alice' })) // create with a claim
  await assertSucceeds(setDoc(doc(alice,'trips',T,'members','m0'), { name:'renamed', order:0 }, { merge:true })) // merge keeps claimedBy
  assert.equal((await getDoc(doc(alice,'trips',T,'members','m0'))).data().claimedBy, 'carol')
  await assertFails(setDoc(doc(alice,'trips',T,'members','m0'), { name:'x', order:0 })) // full overwrite would erase the claim
  await assertFails(updateDoc(doc(carol,'trips',T,'members','m2'), { claimedBy:'carol' }))
})
await t('unclaim: only yourself, in one batch with the claim doc; owner can clear any claim', async () => {
  const dangling = writeBatch(carol); dangling.delete(doc(carol,'trips',T,'claims','carol')); await assertFails(dangling.commit())     // claim doc alone
  const half = writeBatch(carol); half.update(doc(carol,'trips',T,'members','m0'), { claimedBy: deleteField() }); await assertFails(half.commit()) // field alone
  const other = writeBatch(carol); other.delete(doc(carol,'trips',T,'claims','fay')); other.update(doc(carol,'trips',T,'members','m2'), { claimedBy: deleteField() }); await assertFails(other.commit())
  const own = writeBatch(carol); own.delete(doc(carol,'trips',T,'claims','carol')); own.update(doc(carol,'trips',T,'members','m0'), { claimedBy: deleteField() }); await assertSucceeds(own.commit())
  assert.equal((await getDoc(doc(alice,'trips',T,'members','m0'))).data().claimedBy, undefined)
  // after unclaiming she can claim another member
  const b = writeBatch(carol); b.set(doc(carol,'trips',T,'claims','carol'), { memberId:'m1', claimedAt:'n' }); b.update(doc(carol,'trips',T,'members','m1'), { claimedBy:'carol' }); await assertSucceeds(b.commit())
  // owner clears fay's claim (must also remove claim doc)
  const bad = writeBatch(alice); bad.update(doc(alice,'trips',T,'members','m2'), { claimedBy: deleteField() }); await assertFails(bad.commit())
  const clear = writeBatch(alice); clear.delete(doc(alice,'trips',T,'claims','fay')); clear.update(doc(alice,'trips',T,'members','m2'), { claimedBy: deleteField() }); await assertSucceeds(clear.commit())
  // an editor/other member cannot clear someone else's claim
  const nope = writeBatch(fay); nope.delete(doc(fay,'trips',T,'claims','carol')); nope.update(doc(fay,'trips',T,'members','m1'), { claimedBy: deleteField() }); await assertFails(nope.commit())
})
await t('deleting a claimed split member leaves a stale claim doc that its owner can delete; leaving clears claim', async () => {
  const b = writeBatch(alice); b.delete(doc(alice,'trips',T,'members','m1')); await assertSucceeds(b.commit()) // owner deletes the member row
  const stale = writeBatch(carol); stale.delete(doc(carol,'trips',T,'claims','carol')); await assertSucceeds(stale.commit()) // now allowed (member row gone)
  const c = writeBatch(fay); c.set(doc(fay,'trips',T,'claims','fay'), { memberId:'m4', claimedAt:'n' }); c.update(doc(fay,'trips',T,'members','m4'), { claimedBy:'fay' }); await assertSucceeds(c.commit())
  const leave = writeBatch(fay) // leaving: remove membership + clear claim in the same batch
  leave.update(doc(fay,'trips',T), { memberUids: arrayRemove('fay'), 'roles.fay': deleteField() })
  leave.delete(doc(fay,'trips',T,'claims','fay')); leave.update(doc(fay,'trips',T,'members','m4'), { claimedBy: deleteField() })
  leave.delete(doc(fay,'trips',T,'people','fay')); leave.delete(doc(fay,'trips',T,'joins','fay')); await assertSucceeds(leave.commit())
  assert.equal((await getDoc(doc(alice,'trips',T,'members','m4'))).data().claimedBy, undefined)
})
await t('delete: non-owner cannot delete trip or subdocs of others; owner deletes all in batches (subdocs first, trip last)', async () => {
  await assertFails(deleteDoc(doc(carol,'trips',T)))
  const snap = await getDocs(collection(alice,'trips',T,'expenses'))
  const refs = [...snap.docs.map(d=>d.ref)]
  for (const n of ['members','people','joins','invites','claims']) refs.push(...(await getDocs(collection(alice,'trips',T,n))).docs.map(d=>d.ref))
  for (let i=0;i<refs.length;i+=499) { const b = writeBatch(alice); refs.slice(i,i+499).forEach(r=>b.delete(r)); await assertSucceeds(b.commit()) }
  await assertFails(deleteDoc(doc(bob,'trips',T)))
  const last = writeBatch(alice); last.delete(doc(alice,'trips',T))
  if (!stage1) last.set(doc(alice,'tripQuota','alice'), { count:1, lastDeletedTripId:T })
  await assertSucceeds(last.commit())
  await assertFails(getDoc(doc(carol,'trips',T,'members','m0')))
})
if (!stage1) {
  const quotaUser = db('quota-user'), uid = 'quota-user'
  const quotaRef = doc(quotaUser, 'tripQuota', uid)
  await env.withSecurityRulesDisabled(async context => {
    const seed = context.firestore()
    await setDoc(doc(seed, 'access', uid), { status:'approved' })
    await setDoc(doc(seed, 'tripQuota', uid), { count:8 })
    for (let i = 0; i < 8; i++) await setDoc(doc(seed, 'trips', `quota-${i}`), tripData(uid))
  })
  const create = (id, count, extra = []) => {
    const b = writeBatch(quotaUser)
    b.set(doc(quotaUser, 'trips', id), tripData(uid))
    for (const other of extra) b.set(doc(quotaUser, 'trips', other), tripData(uid))
    b.set(quotaRef, { count, lastCreatedTripId:id })
    return b.commit()
  }
  await t('quota: creating without bump, bump by 2, or multiple trips for one bump is denied', async () => {
    await assertFails(setDoc(doc(quotaUser, 'trips', 'quota-no-bump'), tripData(uid)))
    await assertFails(create('quota-bump-two', 10))
    await assertFails(create('quota-multi', 9, ['quota-extra']))
    assert.equal((await getDoc(quotaRef)).data().count, 8)
    await assertSucceeds(create('quota-8', 9))
  })
  await t('quota: 10th succeeds, 11th denied, no quota increment on rejected creation', async () => {
    await assertSucceeds(create('quota-9', 10))
    await assertFails(create('quota-10', 11))
    assert.equal((await getDoc(quotaRef)).data().count, 10)
  })
  await t('quota: lowering alone, forged deletion, negative/fractional/extra keys, foreign quota writes denied', async () => {
    await assertFails(setDoc(quotaRef, { count:9 }))
    await assertFails(setDoc(quotaRef, { count:9, lastDeletedTripId:'quota-0' }))
    for (const data of [{count:-1}, {count:10.5}, {count:10, extra:true}]) await assertFails(setDoc(quotaRef, data))
    await assertFails(setDoc(doc(alice, 'tripQuota', uid), {count:11}))
    await assertFails(setDoc(doc(quotaUser, 'tripQuota', 'alice'), {count:11}))
    await assertFails(getDoc(doc(alice, 'tripQuota', uid)))
    await assertFails(deleteDoc(quotaRef))
    const foreign = writeBatch(quotaUser)
    foreign.delete(doc(quotaUser, 'trips', 'old'))
    foreign.set(quotaRef, {count:9, lastDeletedTripId:'old'})
    await assertFails(foreign.commit())
  })
  await t('quota: an account at 10 can still join someone else through an invite', async () => {
    const token = 'quota_invite_'.padEnd(30, 'q')
    await assertSucceeds(setDoc(doc(alice, 'trips', 'old', 'invites', token), {role:'viewer', revoked:false, createdBy:'alice'}))
    await assertSucceeds(join(quotaUser, uid, token, 'viewer', 'old'))
    assert.equal((await getDoc(quotaRef)).data().count, 10)
  })
  await t('quota: delete requires matching decrement, then a new trip can be created', async () => {
    await assertFails(deleteDoc(doc(quotaUser, 'trips', 'quota-9')))
    const wrong = writeBatch(quotaUser)
    wrong.delete(doc(quotaUser, 'trips', 'quota-9'))
    wrong.set(quotaRef, {count:9, lastDeletedTripId:'quota-0'})
    await assertFails(wrong.commit())
    const b = writeBatch(quotaUser)
    b.delete(doc(quotaUser, 'trips', 'quota-9'))
    b.set(quotaRef, {count:9, lastDeletedTripId:'quota-9'})
    await assertSucceeds(b.commit())
    await assertSucceeds(create('quota-replacement', 10))
  })
  await t('quota: verified admin can create beyond 10 without any quota doc', async () => {
    for (let i = 0; i < 12; i++) await assertSucceeds(setDoc(doc(admin, 'trips', `admin-unlimited-${i}`), tripData('admin')))
    await assertSucceeds(deleteDoc(doc(admin, 'trips', 'admin-unlimited-0')))
  })
}
console.log(pass, 'passed'); await env.cleanup()
