// Firestore rules authorization tests (run in the Firebase Emulator; needs Java 11+).
// Run from repo root:
//   npx -y firebase-tools emulators:exec --only firestore --project demo-split-bill "node tests/emulator/rules.emulator.mjs"
// (or: npm run test:rules). Requires devDependency @firebase/rules-unit-testing. Not part of `npm test`.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { readFileSync } from 'node:fs'
import { doc, setDoc, getDoc, getDocs, collection, writeBatch, updateDoc, deleteDoc, query, where } from 'firebase/firestore'
import assert from 'node:assert'
const env = await initializeTestEnvironment({ projectId: 'demo-split-bill', firestore: { host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1', port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(":")[1] || 8085), rules: readFileSync(new URL('../../firestore.rules', import.meta.url),'utf8') } })
let pass = 0
const t = async (name, fn) => { try { await fn(); pass++; console.log('ok  ', name) } catch (e) { console.log('FAIL', name, e.message.slice(0,200)); process.exitCode = 1 } }
const alice = env.authenticatedContext('alice').firestore()
const bob = env.authenticatedContext('bob').firestore()
const anon = env.unauthenticatedContext().firestore()
const trip = uid => ({ ownerUid: uid, memberUids: [uid], name: 'x', schemaVersion: 3 })
await t('owner creates trip + 30 members + 400 expenses in ONE batch', async () => {
  const b = writeBatch(alice); b.set(doc(alice,'trips','t1'), trip('alice'))
  for (let i=0;i<30;i++) b.set(doc(alice,'trips','t1','members','m'+i), {name:'n'+i})
  for (let i=0;i<400;i++) b.set(doc(alice,'trips','t1','expenses','e'+i), {amount:i})
  await assertSucceeds(b.commit())
})
await t('owner 499 expenses-only batch update on existing trip', async () => {
  const b = writeBatch(alice); for (let i=0;i<499;i++) b.set(doc(alice,'trips','t1','expenses','x'+i), {amount:i}); await assertSucceeds(b.commit())
})
await t('owner reads trip, lists own trips, reads subcollections', async () => {
  await assertSucceeds(getDoc(doc(alice,'trips','t1')))
  const s = await assertSucceeds(getDocs(query(collection(alice,'trips'), where('ownerUid','==','alice')))); assert.equal(s.size,1)
  const e = await assertSucceeds(getDocs(collection(alice,'trips','t1','expenses'))); assert.equal(e.size,899)
})
await t('other user cannot read trip / list / subcollection', async () => {
  await assertFails(getDoc(doc(bob,'trips','t1')))
  await assertFails(getDocs(collection(bob,'trips','t1','expenses')))
  await assertFails(getDocs(query(collection(bob,'trips'), where('ownerUid','==','alice'))))
  await assertFails(getDocs(collection(bob,'trips')))
})
await t('other user cannot write expenses/members/update/delete in alice trip', async () => {
  await assertFails(setDoc(doc(bob,'trips','t1','expenses','evil'), {a:1}))
  await assertFails(setDoc(doc(bob,'trips','t1','members','evil'), {a:1}))
  await assertFails(updateDoc(doc(bob,'trips','t1'), {name:'hacked'}))
  await assertFails(deleteDoc(doc(bob,'trips','t1')))
  await assertFails(deleteDoc(doc(bob,'trips','t1','expenses','e1')))
})
await t('bob cannot hijack by batch: set trip owned by bob over alice trip + expenses', async () => {
  const b = writeBatch(bob); b.set(doc(bob,'trips','t1'), trip('bob')); b.set(doc(bob,'trips','t1','expenses','e1'), {a:1}); await assertFails(b.commit())
})
await t('bob cannot create trip with ownerUid alice', async () => { await assertFails(setDoc(doc(bob,'trips','t2'), trip('alice'))) })
await t('bob cannot write expense in a trip that does not exist', async () => { await assertFails(setDoc(doc(bob,'trips','nope','expenses','e'), {a:1})) })
await t('alice cannot change ownerUid', async () => { await assertFails(updateDoc(doc(alice,'trips','t1'), {ownerUid:'bob'})) })
await t('alice can update name', async () => { await assertSucceeds(updateDoc(doc(alice,'trips','t1'), {name:'renamed'})) })
await t('unauthenticated denied', async () => {
  await assertFails(getDoc(doc(anon,'trips','t1'))); await assertFails(setDoc(doc(anon,'trips','t9'), trip('x')))
})
await t('users doc own only', async () => {
  await assertSucceeds(setDoc(doc(alice,'users','alice'), {displayName:'A'}))
  await assertFails(getDoc(doc(bob,'users','alice'))); await assertFails(setDoc(doc(bob,'users','alice'), {a:1}))
})
await t('other collections denied', async () => { await assertFails(setDoc(doc(alice,'misc','x'), {a:1})) })
await t('owner deletes trip + subdocs in one batch', async () => {
  const b = writeBatch(alice); b.delete(doc(alice,'trips','t1'))
  for (let i=0;i<30;i++) b.delete(doc(alice,'trips','t1','members','m'+i))
  for (let i=0;i<400;i++) b.delete(doc(alice,'trips','t1','expenses','e'+i)); await assertSucceeds(b.commit())
})
console.log(pass, 'passed'); await env.cleanup()
