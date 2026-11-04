import test from 'brittle'
import crypto from 'hypercore-crypto'
import { createMember, createGroup, prove, verify, check, close } from '../index.js'

test('the pure-JS check agrees with snarkjs on good and bad proofs', async (t) => {
  const member = createMember()
  const group = createGroup([member.commitment, createMember().commitment])
  const postKey = crypto.randomBytes(32)
  const contentHash = crypto.randomBytes(32)
  const auth = await prove({ member, group, groupId: 'g', postKey, contentHash })
  const opts = () => ({ postKey, contentHash, roots: [group.root] })

  t.is((await check(auth, opts())).ok, true)
  t.is((await verify(auth, opts())).ok, true)

  const other = { ...opts(), contentHash: crypto.randomBytes(32) }
  t.is((await check(auth, other)).reason, 'proof is for another post')

  const tampered = { ...auth, proof: { ...auth.proof, points: [...auth.proof.points].reverse() } }
  t.is((await check(tampered, opts())).ok, false)
  t.is((await check(auth, { ...opts(), roots: ['1'] })).reason, 'unknown or retired group root')
})

test('teardown', async () => {
  await close()
})
