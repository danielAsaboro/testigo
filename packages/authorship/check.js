// verify() without snarkjs: the same checks, with the Groth16 pairing done in
// plain JavaScript (groth16.js). Phones use this; so can anyone else.

import b4a from 'b4a'
import { TREE_DEPTH, dailyScope, inWindow, knownRoot, postMessage } from './fields.js'
import { verifyProof } from './groth16.js'

export async function check(authorship, { postKey, contentHash, roots, limit = 3, nullifiers = new Map() }) {
  const { groupId, date, slot, proof } = authorship || {}
  if (!proof) return reject('missing proof')

  if (!Number.isInteger(slot) || slot < 0 || slot >= limit) return reject('slot over the daily limit')
  if (!inWindow(date)) return reject('proof is for another day')
  if (proof.merkleTreeDepth !== TREE_DEPTH) return reject('wrong tree depth')
  if (!(await knownRoot(roots, proof.merkleTreeRoot))) return reject('unknown or retired group root')
  if (BigInt(proof.message) !== postMessage(postKey, contentHash)) return reject('proof is for another post')
  if (BigInt(proof.scope) !== dailyScope(groupId, date, slot)) return reject('proof is for another scope')

  const seen = nullifiers.get(proof.nullifier)
  if (seen && !b4a.equals(seen, postKey)) return reject('nullifier already used')

  if (!(await verifyProof(proof))) return reject('invalid proof')

  nullifiers.set(proof.nullifier, postKey)
  return { ok: true, reason: null }
}

function reject(reason) {
  return { ok: false, reason }
}
