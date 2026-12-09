// Integration test: the REAL cloudStore client against the REAL firestore.rules in the Firebase Emulator.
// Run with `npm run test:rules` (needs Java 11+; no Firebase login/project). Not part of `npm test`.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import * as firestore from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { createCloudStore } from '../../src/lib/cloudStore'
import { defaultTrip } from '../../src/lib/storage'

// Runs the real client code (cloudStore) against the real rules in the Firebase Emulator.
let env
const users = {}
const stores = {}
const wait = (ms = 50) => new Promise(resolve => setTimeout(resolve, ms))
const user = uid => ({ uid, displayName: uid.toUpperCase(), photoURL: '', email: `${uid}@x.test` })
const failsWith = async promise => { try { await promise } catch (error) { return error } throw new Error('expected failure') }
const addExpense = (data, id, amount = 100) => data.trip.expenses.push({ id, amount, currency: 'TWD', fxRate: 1, fxSource: 'base',
  amountInBase: amount, paidBy: data.trip.members[0].id, sharedWith: data.trip.members.map(m => m.id), description: id, createdAt: new Date().toISOString() })

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':')
  env = await initializeTestEnvironment({ projectId: 'demo-split-bill-e2e', firestore: { host, port: Number(port), rules: readFileSync(process.env.RULES_FILE || 'firestore.rules', 'utf8') } })
  for (const uid of ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'gina']) {
    await env.withSecurityRulesDisabled(context => firestore.setDoc(firestore.doc(context.firestore(), 'access', uid), { status: 'approved' }))
    users[uid] = user(uid)
    const db = env.authenticatedContext(uid, { email:users[uid].email, email_verified:true }).firestore()
    stores[uid] = createCloudStore(async () => ({ db, auth: { currentUser: { uid } }, firestore }))
  }
})
afterAll(() => env?.cleanup())

describe('殘留認領修復與刪除成員清理（實際 client 與規則）', () => {
  let data, id, ownerDb
  const clone = value => JSON.parse(JSON.stringify(value))
  async function readRow(name, uid) {
    let snapshot
    await env.withSecurityRulesDisabled(async context => {
      snapshot = await firestore.getDocFromServer(firestore.doc(context.firestore(), 'trips', id, name, uid))
    })
    return snapshot
  }
  async function deleteMember(memberId, uid, role) {
    const base = await stores[uid].loadTrip(id), next = clone(base.data)
    next.trip.members = next.trip.members.filter(member => member.id !== memberId)
    await stores[uid].saveChanges(base, next, role, users[uid])
  }
  beforeEach(async () => {
    data = defaultTrip(); id = data.trip.id
    ownerDb = env.authenticatedContext('alice', { email: users.alice.email, email_verified: true }).firestore()
    await stores.alice.createTrip(data, users.alice)
    const editor = await stores.alice.createInvite(id, 'editor', 'Claims', users.alice)
    const viewer = await stores.alice.createInvite(id, 'viewer', 'Claims', users.alice)
    await stores.bob.joinTrip(id, editor.token, users.bob)
    await stores.carol.joinTrip(id, viewer.token, users.carol)
  })
  afterEach(async () => { await stores.alice.deleteTrip(id) })

  it.each(['alice', 'bob', 'carol'])('成員刪除留下舊 claim 後，%s 可重新認領其他成員', async uid => {
    const [old, next] = data.trip.members
    await stores[uid].claimMember(id, old.id, users[uid])
    // 模擬舊版只刪成員列，留下 claims/{uid} 的實際重現順序。
    await firestore.deleteDoc(firestore.doc(ownerDb, 'trips', id, 'members', old.id))
    expect((await readRow('claims', uid)).data().memberId).toBe(old.id)
    await stores[uid].claimMember(id, next.id, users[uid])
    expect((await readRow('claims', uid)).data().memberId).toBe(next.id)
    expect((await readRow('members', next.id)).data().claimedBy).toBe(uid)
  })
  it('同一成員缺少 claimedBy 時，也能先清除殘留 claim 再認領', async () => {
    const member = data.trip.members[0]
    await stores.carol.claimMember(id, member.id, users.carol)
    await env.withSecurityRulesDisabled(context => firestore.updateDoc(
      firestore.doc(context.firestore(), 'trips', id, 'members', member.id), { claimedBy: firestore.deleteField() }))
    await stores.carol.claimMember(id, member.id, users.carol)
    expect((await readRow('members', member.id)).data().claimedBy).toBe('carol')
    expect((await readRow('claims', 'carol')).data().memberId).toBe(member.id)
  })
  it('殘留 claim 指向別人已認領的成員時，只清除自己的紀錄', async () => {
    const [old, next] = data.trip.members
    await stores.bob.claimMember(id, old.id, users.bob)
    await env.withSecurityRulesDisabled(context => firestore.setDoc(
      firestore.doc(context.firestore(), 'trips', id, 'claims', 'carol'), { memberId: old.id, claimedAt: new Date().toISOString() }))
    await stores.carol.claimMember(id, next.id, users.carol)
    expect((await readRow('members', old.id)).data().claimedBy).toBe('bob')
    expect((await readRow('claims', 'bob')).data().memberId).toBe(old.id)
    expect((await readRow('claims', 'carol')).data().memberId).toBe(next.id)
  })
  it('有效認領回報 already-claimed，原有紀錄與成員保持完整', async () => {
    const [old, next] = data.trip.members
    await stores.alice.claimMember(id, old.id, users.alice)
    for (const member of [old, next]) {
      expect(await failsWith(stores.alice.claimMember(id, member.id, users.alice))).toMatchObject({ code: 'cloud/already-claimed' })
    }
    expect((await readRow('claims', 'alice')).data().memberId).toBe(old.id)
    expect((await readRow('members', old.id)).data().claimedBy).toBe('alice')
    expect((await readRow('members', next.id)).data().claimedBy).toBeUndefined()
  })
  it('已驗證 email 的 admin 無 access 文件仍可認領、修復殘留紀錄', async () => {
    const admin = { ...user('claim-admin'), email: 'vanessa7591@gmail.com' }
    const db = env.authenticatedContext(admin.uid, { email: admin.email, email_verified: true }).firestore()
    const store = createCloudStore(async () => ({ db, auth: { currentUser: admin }, firestore }))
    expect((await firestore.getDocFromServer(firestore.doc(db, 'access', admin.uid))).exists()).toBe(false)
    const invite = await stores.alice.createInvite(id, 'viewer', 'Claims', users.alice)
    await store.joinTrip(id, invite.token, admin)
    const [old, next] = data.trip.members
    await store.claimMember(id, old.id, admin)
    expect((await readRow('members', old.id)).data().claimedBy).toBe(admin.uid)
    await firestore.deleteDoc(firestore.doc(ownerDb, 'trips', id, 'members', old.id))
    await store.claimMember(id, next.id, admin)
    expect((await readRow('claims', admin.uid)).data().memberId).toBe(next.id)
    expect((await readRow('members', next.id)).data().claimedBy).toBe(admin.uid)
  })
  it('owner 用 saveChanges 刪除別人認領的成員時清理 claim，保留其他成員認領', async () => {
    const [removed, kept] = data.trip.members
    await stores.bob.claimMember(id, removed.id, users.bob)
    await stores.carol.claimMember(id, kept.id, users.carol)
    await deleteMember(removed.id, 'alice', 'owner')
    expect((await readRow('members', removed.id)).exists()).toBe(false)
    expect((await readRow('claims', 'bob')).exists()).toBe(false)
    expect((await readRow('claims', 'carol')).data().memberId).toBe(kept.id)
  })
  it('editor 用 saveChanges 刪除本人認領的成員時清理自己的 claim', async () => {
    const member = data.trip.members[0]
    await stores.bob.claimMember(id, member.id, users.bob)
    await deleteMember(member.id, 'bob', 'editor')
    expect((await readRow('members', member.id)).exists()).toBe(false)
    expect((await readRow('claims', 'bob')).exists()).toBe(false)
  })
  it('editor 刪除別人的已認領成員仍成功，不送出無權限的 claim 刪除；本人下次認領自動修復', async () => {
    const [removed, next] = data.trip.members
    await stores.carol.claimMember(id, removed.id, users.carol)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await deleteMember(removed.id, 'bob', 'editor')
      expect(warn).not.toHaveBeenCalled()
    } finally { warn.mockRestore() }
    expect((await readRow('members', removed.id)).exists()).toBe(false)
    expect((await readRow('claims', 'carol')).data().memberId).toBe(removed.id)
    await stores.carol.claimMember(id, next.id, users.carol)
    expect((await readRow('claims', 'carol')).data().memberId).toBe(next.id)
  })
  it.each(['alice', 'bob'])('重設資料經 saveChanges 同步時，%s 清理規則允許的 claims', async uid => {
    const [own, other] = data.trip.members
    await stores.bob.claimMember(id, own.id, users.bob)
    await stores.carol.claimMember(id, other.id, users.carol)
    const base = await stores[uid].loadTrip(id), fresh = defaultTrip()
    // 與 restoreDefaults 相同：保留旅程 id，所有成員換成新的 id。
    fresh.trip.id = id
    await stores[uid].saveChanges(base, fresh, uid === 'alice' ? 'owner' : 'editor', users[uid])
    expect((await stores.alice.loadTrip(id)).data.trip.members.map(member => member.id).sort()).toEqual(fresh.trip.members.map(member => member.id).sort())
    expect((await readRow('claims', 'bob')).exists()).toBe(false)
    expect((await readRow('claims', 'carol')).exists()).toBe(uid !== 'alice')
  })
})

describe('collaboration flow against real rules', () => {
  const data = defaultTrip()
  data.trip.name = 'Tokyo'
  addExpense(data, 'e1'); addExpense(data, 'e2', 250)
  const id = data.trip.id
  let editorInvite, viewerInvite

  it('owner creates a trip and loads it back unchanged', async () => {
    await stores.alice.createTrip(data, users.alice)
    const loaded = await stores.alice.loadTrip(id)
    expect(loaded.data.trip.expenses.map(e => e.id)).toEqual(['e1', 'e2'])
    expect(loaded.data.trip.members.map(m => m.name)).toEqual(data.trip.members.map(m => m.name))
    expect(loaded.trip.memberUids).toEqual(['alice'])
  })

  it('owner generates editor + viewer links; non-owner cannot list/create', async () => {
    editorInvite = await stores.alice.createInvite(id, 'editor', 'Tokyo', users.alice)
    viewerInvite = await stores.alice.createInvite(id, 'viewer', 'Tokyo', users.alice)
    expect(editorInvite.token.length).toBeGreaterThanOrEqual(32)
    expect(await stores.alice.listInvites(id)).toHaveLength(2)
    await failsWith(stores.bob.listInvites(id))
    await failsWith(stores.bob.createInvite(id, 'editor', 'x', users.bob))
  })

  it('stranger cannot read the trip; joining with a bad token fails', async () => {
    await failsWith(stores.bob.loadTrip(id))
    await failsWith(stores.bob.joinTrip(id, 'nope'.padEnd(40, 'x'), users.bob))
  })

  it('bob joins as editor, carol as viewer; joining twice is a no-op', async () => {
    await stores.bob.joinTrip(id, editorInvite.token, users.bob)
    await stores.carol.joinTrip(id, viewerInvite.token, users.carol)
    await stores.bob.joinTrip(id, editorInvite.token, users.bob)
    const trip = (await stores.alice.loadTrip(id)).trip
    expect(trip.memberUids.sort()).toEqual(['alice', 'bob', 'carol'])
    expect(trip.roles).toEqual({ bob: 'editor', carol: 'viewer' })
  })

  it('realtime: alice sees bob\'s new expense live, with per-row writes', async () => {
    const seen = []
    const stop = stores.alice.subscribeTrip(id, snap => snap && seen.push(snap.data.trip.expenses.map(e => e.id)), error => { throw error })
    await wait(300)
    const base = (await stores.bob.loadTrip(id))
    const next = JSON.parse(JSON.stringify(base.data)); addExpense(next, 'e3', 75)
    await stores.bob.saveChanges(base, next, 'editor', users.bob)
    await wait(500)
    stop()
    expect(seen.at(-1)).toEqual(['e1', 'e2', 'e3'])
  })

  it('editor can edit rows, rename and update rates (only allowed trip fields)', async () => {
    const base = await stores.bob.loadTrip(id)
    const next = JSON.parse(JSON.stringify(base.data))
    next.trip.name = 'Tokyo 2026'
    next.trip.fxRates = { JPY: { rate: 0.21, source: 'official', updatedAt: 'x' } }
    next.trip.expenses = next.trip.expenses.filter(e => e.id !== 'e1')
    next.trip.members.push({ id: 'm-new', name: 'Newbie' })
    next.trip.updatedAt = new Date().toISOString()
    await stores.bob.saveChanges(base, next, 'editor', users.bob)
    const after = await stores.alice.loadTrip(id)
    expect(after.data.trip.name).toBe('Tokyo 2026')
    expect(after.data.trip.expenses.map(e => e.id)).toEqual(['e2', 'e3'])
    expect(after.data.trip.members.map(m => m.name)).toContain('Newbie')
    expect(after.trip.roles).toEqual({ bob: 'editor', carol: 'viewer' }) // untouched by editor writes
    expect(after.trip.memberUids).toHaveLength(3)
  })

  it('viewer cannot write (client guard and rules)', async () => {
    const base = await stores.carol.loadTrip(id)
    const next = JSON.parse(JSON.stringify(base.data)); addExpense(next, 'sneaky')
    await failsWith(stores.carol.saveChanges(base, next, 'viewer', users.carol))
    await failsWith(stores.carol.saveChanges(base, next, 'editor', users.carol)) // lying about the role is rejected by rules
    const after = await stores.alice.loadTrip(id)
    expect(after.data.trip.expenses.map(e => e.id)).not.toContain('sneaky')
  })

  it('nobody but the owner can change roles, remove others or delete', async () => {
    await failsWith(stores.bob.setRole(id, 'carol', 'editor'))
    await failsWith(stores.bob.removeMember(id, 'carol'))
    await failsWith(stores.carol.setRole(id, 'carol', 'editor'))
    const err = await failsWith(stores.bob.deleteTrip(id))
    expect(err.message).toBe('cloud/not-owner')
    expect((await stores.alice.loadTrip(id)).data.trip.expenses.length).toBeGreaterThan(0) // nothing was deleted
  })

  it('owner promotes carol, then she can write', async () => {
    await stores.alice.setRole(id, 'carol', 'editor')
    const base = await stores.carol.loadTrip(id)
    const next = JSON.parse(JSON.stringify(base.data)); addExpense(next, 'by-carol')
    await stores.carol.saveChanges(base, next, 'editor', users.carol)
    expect((await stores.alice.loadTrip(id)).data.trip.expenses.map(e => e.id)).toContain('by-carol')
  })

  it('regenerate: revoke old link + new link; revoked link cannot be used', async () => {
    const fresh = await stores.alice.createInvite(id, 'editor', 'Tokyo', users.alice, [editorInvite.token])
    await failsWith(stores.dave.joinTrip(id, editorInvite.token, users.dave))
    await stores.dave.joinTrip(id, fresh.token, users.dave)
    expect((await stores.alice.loadTrip(id)).trip.roles.dave).toBe('editor')
  })

  it('trip list is live and includes shared trips', async () => {
    const lists = []
    const stop = stores.bob.subscribeTrips('bob', rows => lists.push(rows.map(r => [r.id, r.role])), error => { throw error })
    await wait(500); stop()
    expect(lists.at(-1)).toEqual([[id, 'editor']])
  })

  it('claims: member claims a split member; one per account, one per member; merge-writes keep it', async () => {
    const members = (await stores.alice.loadTrip(id)).data.trip.members
    const [m0, m1, m2] = members.map(m => m.id)
    await stores.carol.claimMember(id, m0, users.carol) // editor
    await failsWith(stores.dave.claimMember(id, m0, users.dave)) // already claimed
    await failsWith(stores.carol.claimMember(id, m1, users.carol)) // second claim for same account
    await stores.dave.claimMember(id, m1, users.dave)
    let loaded = (await stores.bob.loadTrip(id)).data.trip.members
    expect(loaded.find(m => m.id === m0).claimedBy).toBe('carol')
    expect(loaded.find(m => m.id === m1).claimedBy).toBe('dave')
    // an editor rewriting member rows (rename) must not drop or forge claims
    const base = await stores.bob.loadTrip(id)
    const next = JSON.parse(JSON.stringify(base.data)); next.trip.members.find(m => m.id === m0).name = 'Renamed'; next.trip.members.find(m => m.id === m1).claimedBy = 'bob'
    await stores.bob.saveChanges(base, next, 'editor', users.bob)
    loaded = (await stores.alice.loadTrip(id)).data.trip.members
    expect(loaded.find(m => m.id === m0)).toMatchObject({ name: 'Renamed', claimedBy: 'carol' })
    expect(loaded.find(m => m.id === m1).claimedBy).toBe('dave')
    // a live subscriber sees claims
    const seen = []
    const stop = stores.bob.subscribeTrip(id, snap => snap && seen.push(snap.data.trip.members.map(m => m.claimedBy || null)), error => { throw error })
    await wait(300)
    await stores.dave.unclaimMember(id, 'dave')
    await wait(400); stop()
    expect(seen.at(-1)).not.toContain('dave')
    // others cannot clear or unclaim for someone else; owner can clear any
    await failsWith(stores.bob.unclaimMember(id, 'carol'))
    await stores.alice.unclaimMember(id, 'carol')
    loaded = (await stores.alice.loadTrip(id)).data.trip.members
    expect(loaded.every(m => !m.claimedBy)).toBe(true)
    await stores.carol.claimMember(id, m2, users.carol) // free again after clear
  })

  it('editors create/list/revoke only their own links; owner sees and revokes all', async () => {
    const mine = await stores.bob.createInvite(id, 'viewer', 'Tokyo', users.bob)
    await failsWith(stores.bob.createInvite(id, 'owner', 'Tokyo', users.bob))
    expect((await stores.bob.listInvites(id, users.bob, 'editor')).map(i => i.token)).toEqual([mine.token])
    expect((await stores.alice.listInvites(id, users.alice, 'owner')).length).toBeGreaterThan(1)
    const ownerLink = (await stores.alice.listInvites(id, users.alice, 'owner')).find(i => i.createdBy === 'alice' && !i.revoked)
    await failsWith(stores.bob.revokeInvite(id, ownerLink.token)) // not bob's
    await failsWith(stores.bob.createInvite(id, 'editor', 'Tokyo', users.bob, [ownerLink.token])) // regenerate over others' link
    const again = await stores.bob.createInvite(id, 'viewer', 'Tokyo', users.bob, [mine.token])
    await stores.alice.revokeInvite(id, again.token) // owner can revoke anyone's
    expect((await stores.alice.listInvites(id, users.alice, 'owner')).find(i => i.token === again.token).revoked).toBe(true)
  })

  it('member leaves; owner removes a member; both lose access immediately', async () => {
    await stores.dave.leaveTrip(id, users.dave)
    await failsWith(stores.dave.loadTrip(id))
    await stores.alice.removeMember(id, 'carol')
    expect((await stores.alice.loadTrip(id)).data.trip.members.every(m => !m.claimedBy)).toBe(true) // removal cleared her claim
    await failsWith(stores.carol.loadTrip(id))
    await failsWith(stores.carol.saveChanges(await stores.alice.loadTrip(id), data, 'editor', users.carol))
    expect((await stores.alice.loadTrip(id)).trip.memberUids.sort()).toEqual(['alice', 'bob'])
    await failsWith(stores.alice.leaveTrip(id, users.alice)) // owner cannot leave
  })

  it('owner deletes the whole trip including subcollections', async () => {
    await stores.alice.deleteTrip(id)
    await failsWith(stores.alice.loadTrip(id))
    await failsWith(stores.bob.loadTrip(id))
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore()
      for (const name of ['members', 'expenses', 'people', 'joins', 'invites']) {
        expect((await firestore.getDocs(firestore.collection(db, 'trips', id, name))).size).toBe(0)
      }
    })
  })

  it('deleting a large trip chunks batches (>499 docs) and removes the trip last', async () => {
    const big = defaultTrip()
    for (let i = 0; i < 520; i++) addExpense(big, `x${i}`, i + 1)
    await stores.alice.createTrip(big, users.alice)
    expect((await stores.alice.loadTrip(big.trip.id)).data.trip.expenses).toHaveLength(520)
    await stores.alice.deleteTrip(big.trip.id)
    await failsWith(stores.alice.loadTrip(big.trip.id))
  })
})

describe('invite expiry against real rules', () => {
  const data = defaultTrip()
  data.trip.name = 'Expiry'
  const id = data.trip.id
  const inPast = async (run, days) => {
    const real = Date.now
    Date.now = () => real() - days * 86400000
    try { return await run() } finally { Date.now = real }
  }

  it('default is 7 days; every choice is stored as a Timestamp, no-limit as null', async () => {
    await stores.alice.createTrip(data, users.alice)
    const by = days => days === undefined ? stores.alice.createInvite(id, 'viewer', 'Expiry', users.alice)
      : stores.alice.createInvite(id, 'viewer', 'Expiry', users.alice, [], days)
    const week = await by(), day = await by(1), month = await by(30), forever = await by(null)
    const left = invite => (invite.expiresAt - Date.now()) / 86400000
    expect(left(week)).toBeGreaterThan(6.9); expect(left(week)).toBeLessThan(7.1)
    expect(left(day)).toBeLessThan(1.1); expect(left(month)).toBeGreaterThan(29.9)
    expect(forever.expiresAt).toBeNull()
    await failsWith(stores.alice.createInvite(id, 'viewer', 'Expiry', users.alice, [], 3))
    const listed = await stores.alice.listInvites(id, users.alice, 'owner')
    expect(listed.find(i => i.token === forever.token)).toMatchObject({ expiresAt: null, expired: false })
    expect(listed.find(i => i.token === week.token).expired).toBe(false)
  })

  it('an expired link cannot be used to join (client check and rules), but a fresh one works', async () => {
    const expired = await inPast(() => stores.alice.createInvite(id, 'editor', 'Expiry', users.alice, [], 1), 2)
    expect((await stores.alice.listInvites(id, users.alice, 'owner')).find(i => i.token === expired.token).expired).toBe(true)
    expect((await failsWith(stores.erin.joinTrip(id, expired.token, users.erin))).message).toBe('cloud/link-expired')
    await failsWith(stores.erin.loadTrip(id))
    // bypass the client check: the rules alone must reject the write
    const erinDb = env.authenticatedContext('erin', { email:users.erin.email, email_verified:true }).firestore()
    await failsWith(firestore.setDoc(firestore.doc(erinDb, 'trips', id, 'joins', 'erin'), { token: expired.token, joinedAt: new Date() }))
    const fresh = await stores.alice.createInvite(id, 'editor', 'Expiry', users.alice)
    await stores.erin.joinTrip(id, fresh.token, users.erin)
    expect((await stores.erin.loadTrip(id)).trip.roles.erin).toBe('editor')
  })

  it('legacy links without expiresAt never expire; existing members are unaffected when their link expires', async () => {
    const legacy = 'legacy'.padEnd(40, 'x')
    await env.withSecurityRulesDisabled(async ctx => {
      await firestore.setDoc(firestore.doc(ctx.firestore(), 'trips', id, 'invites', legacy),
        { role: 'viewer', revoked: false, tripName: 'Expiry', createdAt: new Date(), createdBy: 'alice' })
    })
    await stores.frank.joinTrip(id, legacy, users.frank)
    expect((await stores.frank.loadTrip(id)).trip.roles.frank).toBe('viewer')
    const link = await stores.alice.createInvite(id, 'editor', 'Expiry', users.alice)
    await stores.gina.joinTrip(id, link.token, users.gina)
    await env.withSecurityRulesDisabled(async ctx => {
      await firestore.updateDoc(firestore.doc(ctx.firestore(), 'trips', id, 'invites', link.token), { expiresAt: firestore.Timestamp.fromMillis(Date.now() - 1000) })
    })
    expect((await failsWith(stores.erin.getInvite(id, link.token))).message).toBe('cloud/link-expired')
    await stores.gina.joinTrip(id, link.token, users.gina) // already a member: no-op, no error
    expect((await stores.gina.loadTrip(id)).trip.roles.gina).toBe('editor')
    await stores.alice.deleteTrip(id)
  })
})

// Isolated accounts keep quota scenarios independent of the collaboration flow above.
describe.skipIf(process.env.RULES_FILE === 'firestore.rules.stage1')('owned trip quota with real client and rules', () => {
  async function account(uid) {
    await env.withSecurityRulesDisabled(ctx => firestore.setDoc(firestore.doc(ctx.firestore(), 'access', uid), {status:'approved'}))
    const db = env.authenticatedContext(uid, {email:`${uid}@example.com`, email_verified:true}).firestore()
    const person = user(uid)
    return { db, person, store:createCloudStore(async () => ({db, auth:{currentUser:person}, firestore})) }
  }
  it('backfills a legacy account to 12, blocks creation, then permits creation after deleting down to 9', async () => {
    const {db, person, store} = await account('legacy-quota')
    await env.withSecurityRulesDisabled(async ctx => {
      for (let i = 0; i < 12; i++) await firestore.setDoc(firestore.doc(ctx.firestore(), 'trips', `legacy-quota-${i}`),
        {ownerUid:person.uid, memberUids:[person.uid], name:'Legacy', roles:{}})
    })
    expect(await failsWith(store.createTrip(defaultTrip(), person))).toMatchObject({code:'cloud/trip-limit', count:12})
    expect((await firestore.getDoc(firestore.doc(db, 'tripQuota', person.uid))).data().count).toBe(12)
    for (let i = 0; i < 3; i++) await store.deleteTrip(`legacy-quota-${i}`)
    await store.createTrip(defaultTrip(), person)
    expect((await firestore.getDoc(firestore.doc(db, 'tripQuota', person.uid))).data().count).toBe(10)
  })
  it('uses the higher stored counter and allows only one of two concurrent creations at 9', async () => {
    const {db, person, store} = await account('concurrent-quota')
    // Simulate the conservative stored count from another device; the query sees fewer trips.
    await env.withSecurityRulesDisabled(ctx => firestore.setDoc(firestore.doc(ctx.firestore(), 'tripQuota', person.uid), {count:9}))
    const results = await Promise.allSettled([store.createTrip(defaultTrip(), person), store.createTrip(defaultTrip(), person)])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.find(result => result.status === 'rejected').reason.code).toBe('cloud/trip-limit')
    expect((await firestore.getDoc(firestore.doc(db, 'tripQuota', person.uid))).data().count).toBe(10)
  })
})
