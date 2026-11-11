import test from 'brittle'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { createMember, createGroup, createPostKey, prove, verify, close, today } from '../index.js'

const GROUP = 'nuevo-laredo-1'
// Proofs are accepted for today and yesterday only (fields.js inWindow)
const DATE = today()

function setup() {
  const members = [createMember(), createMember(), createMember()]
  const group = createGroup(members.map((m) => m.commitment))
  return { members, group }
}

function post() {
  return { postKey: createPostKey().publicKey, contentHash: crypto.hash(b4a.from('report body')) }
}

test('a member can prove authorship without saying which member', async (t) => {
  const { members, group } = setup()
  const { postKey, contentHash } = post()

  const authorship = await prove({ member: members[1], group, groupId: GROUP, postKey, contentHash, date: DATE })
  const res = await verify(authorship, { postKey, contentHash, roots: [group.root] })

  t.ok(res.ok, res.reason)
  t.absent(JSON.stringify(authorship).includes(members[1].commitment.toString()), 'commitment not in the proof')
})

test('a proof cannot be moved onto another post', async (t) => {
  const { members, group } = setup()
  const a = post()
  const b = post()

  const authorship = await prove({ member: members[0], group, groupId: GROUP, ...a, date: DATE })
  const res = await verify(authorship, { ...b, roots: [group.root] })

  t.is(res.ok, false)
  t.is(res.reason, 'proof is for another post')
})

test('a member over the daily limit is rejected', async (t) => {
  const { members, group } = setup()
  const nullifiers = new Map()
  const a = post()
  const b = post()

  const first = await prove({ member: members[0], group, groupId: GROUP, ...a, date: DATE, slot: 0 })
  const again = await prove({ member: members[0], group, groupId: GROUP, ...b, date: DATE, slot: 0 })

  t.ok((await verify(first, { ...a, roots: [group.root], nullifiers })).ok)
  t.is((await verify(again, { ...b, roots: [group.root], nullifiers })).reason, 'nullifier already used')

  const over = { ...first, slot: 3 }
  t.is((await verify(over, { ...a, roots: [group.root], limit: 3 })).reason, 'slot over the daily limit')
})

test('a removed member can no longer post', async (t) => {
  const { members, group } = setup()
  const captured = members[2]

  // Editors remove the captured member and publish the new root.
  group.removeMember(group.indexOf(captured.commitment))
  const roots = [group.root]

  // The captor still holds the identity and an old copy of the group.
  const stale = createGroup(members.map((m) => m.commitment))
  const { postKey, contentHash } = post()
  const forged = await prove({ member: captured, group: stale, groupId: GROUP, postKey, contentHash, date: DATE })

  t.is((await verify(forged, { postKey, contentHash, roots })).reason, 'unknown or retired group root')
})

test('teardown', async () => {
  await close()
})
