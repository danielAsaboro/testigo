// Anonymous group authorship.
//
// A post is signed by a throwaway Ed25519 key that is used once and thrown
// away. Alongside it goes a Semaphore proof that says "a member of this group
// wrote the post with this key", without saying which member. Readers trust
// the group, not a person, so there is no long-lived identity to profile,
// hijack or revoke.
//
// Shared by Testigo and the Citizen Blog. Nothing in here knows about
// Hypercore, Hyperswarm or the network.

import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { Identity } from '@semaphore-protocol/identity'
import { Group } from '@semaphore-protocol/group'
import { generateProof, verifyProof } from '@semaphore-protocol/proof'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'

// Every proof uses the same tree depth, whatever the group's real size, so a
// proof never reveals how many members a group has. 16 fits 65,536 members.
export const TREE_DEPTH = 16

export const ARTIFACTS_DIR = fileURLToPath(new URL('./artifacts', import.meta.url))

export function artifactPaths(dir = ARTIFACTS_DIR) {
  return {
    wasm: join(dir, `semaphore-${TREE_DEPTH}.wasm`),
    zkey: join(dir, `semaphore-${TREE_DEPTH}.zkey`)
  }
}

// A member's secret. Restore it from a backup with createMember(exported).
// Never store the mapping from a member to their commitment on the device.
export function createMember(exported) {
  return exported ? Identity.import(exported) : new Identity()
}

export function createGroup(commitments = []) {
  return new Group(commitments.map(BigInt))
}

// A fresh key for one post. Discard the secret key once the post is uploaded.
export function createPostKey() {
  return crypto.keyPair()
}

// Semaphore gives one nullifier per member per scope. Making the scope
// "group + day + slot" and capping the slot gives each member `limit` posts a
// day. A second post in the same slot repeats the nullifier and is rejected.
export function dailyScope(groupId, date, slot) {
  return toField(`testigo/post/${groupId}/${date}/${slot}`)
}

// Corroborations get their own scope per post, so a member can back a post
// at most once, whatever key they use.
export function corroborationScope(groupId, postKey) {
  return toField(`testigo/corroborate/${groupId}/${b4a.toString(postKey, 'hex')}`)
}

// Binds the proof to this post's key and content, so it can't be lifted onto
// another post.
export function postMessage(postKey, contentHash) {
  return toField(b4a.concat([postKey, contentHash]))
}

export async function prove({
  member,
  group,
  groupId,
  postKey,
  contentHash,
  date = today(),
  slot = 0,
  artifacts = artifactPaths()
}) {
  // Without local artifacts Semaphore downloads them over the open internet,
  // from the uploader's real IP. Refuse instead.
  if (!artifacts || !existsSync(artifacts.wasm) || !existsSync(artifacts.zkey)) {
    throw new Error('Semaphore artifacts missing. Run `npm run fetch-artifacts` on a safe network first.')
  }

  const proof = await generateProof(
    member,
    group,
    postMessage(postKey, contentHash),
    dailyScope(groupId, date, slot),
    TREE_DEPTH,
    artifacts
  )

  return { version: 1, groupId, date, slot, proof }
}

// `roots` are the group roots the editors currently publish. A removed
// member's new proofs are made against a tree without them, or against an old
// root that is no longer in `roots`, so they fail here.
//
// `nullifiers` is the reader's memory of nullifiers it has accepted, mapping
// each to the post key that used it. Pass the same Map across calls.
export async function verify(authorship, { postKey, contentHash, roots, limit = 3, nullifiers = new Map() }) {
  const { groupId, date, slot, proof } = authorship || {}
  if (!proof) return reject('missing proof')

  if (!Number.isInteger(slot) || slot < 0 || slot >= limit) return reject('slot over the daily limit')
  if (proof.merkleTreeDepth !== TREE_DEPTH) return reject('wrong tree depth')
  if (!rootSet(roots).has(proof.merkleTreeRoot)) return reject('unknown or retired group root')
  if (BigInt(proof.message) !== postMessage(postKey, contentHash)) return reject('proof is for another post')
  if (BigInt(proof.scope) !== dailyScope(groupId, date, slot)) return reject('proof is for another scope')

  const seen = nullifiers.get(proof.nullifier)
  if (seen && !b4a.equals(seen, postKey)) return reject('nullifier already used')

  if (!(await verifyProof(proof))) return reject('invalid proof')

  nullifiers.set(proof.nullifier, postKey)
  return { ok: true, reason: null }
}

// snarkjs keeps a worker-backed curve alive after proving. Call this before
// exiting a script or test so Node can exit.
export async function close() {
  if (globalThis.curve_bn128) {
    await globalThis.curve_bn128.terminate()
    globalThis.curve_bn128 = null
  }
}

export function today(now = new Date()) {
  return now.toISOString().slice(0, 10)
}

function toField(data) {
  // 32 bytes as a bigint. Semaphore hashes it down into the SNARK field.
  return BigInt('0x' + b4a.toString(crypto.hash(b4a.from(data)), 'hex'))
}

function rootSet(roots) {
  return new Set([...(roots || [])].map(String))
}

function reject(reason) {
  return { ok: false, reason }
}
