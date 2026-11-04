// The values a proof commits to. Pure JavaScript with no Semaphore import,
// so the iPad worklet can check proofs without snarkjs.

import crypto from 'hypercore-crypto'
import b4a from 'b4a'

// Every proof uses the same tree depth, whatever the group's real size, so a
// proof never reveals how many members a group has. 16 fits 65,536 members.
export const TREE_DEPTH = 16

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

export function today(now = new Date()) {
  return now.toISOString().slice(0, 10)
}

function toField(data) {
  // 32 bytes as a bigint. Semaphore hashes it down into the SNARK field.
  return BigInt('0x' + b4a.toString(crypto.hash(b4a.from(data)), 'hex'))
}

// `roots` is a list of valid roots, or an async predicate root => boolean
// for when the valid set lives on a board and is too large to list
export async function knownRoot(roots, root) {
  if (typeof roots === 'function') return !!(await roots(String(root)))
  for (const r of roots || []) if (String(r) === String(root)) return true
  return false
}

// Proofs are accepted for today and yesterday (UTC) only, so a member can't
// reach for an old day's slots, and spent nullifiers need keeping two days
export function inWindow(date, now = new Date()) {
  const day = Date.parse(date + 'T00:00:00Z')
  if (Number.isNaN(day)) return false
  const today = Date.parse(now.toISOString().slice(0, 10) + 'T00:00:00Z')
  return day === today || day === today - 86_400_000
}
