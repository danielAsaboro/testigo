// A group's members on its board, laid out for appends and flat reads.
//
// 'group/<id>'                 header: name, limits, count, epoch, current root
// 'member/<id>/<index, 8 hex>' one commitment, 64 hex chars
// 'root/<id>/<root>'           { epoch } for every root the group has had
//
// A root is valid while its epoch is the header's epoch. Adding a member
// keeps the epoch, so proofs made a moment before still pass; removing one
// bumps it, which retires every older root in one small write.
//
// A join appends one member entry and rewrites the small header, so the
// board grows by a constant per join instead of by the whole member list.
// Readers pull the member range into one flat buffer of count × 32 bytes:
// no per-member objects, membership is a scan over contiguous memory, and
// the decimal strings a proof needs are made only when proving.

import b4a from 'b4a'

export const WIDTH = 32

export const rootKey = (id, root) => 'root/' + id + '/' + root

export const memberKey = (id, index) => 'member/' + id + '/' + index.toString(16).padStart(8, '0')

export function commitmentBytes(commitment) {
  return b4a.from(BigInt(commitment).toString(16).padStart(WIDTH * 2, '0'), 'hex')
}

// Index of `needle` (32 bytes) in a flat buffer of `count` commitments, or -1
export function indexOf(flat, count, needle) {
  // Compare as 32-bit words: 8 per commitment instead of 32 byte compares
  const words = new Uint32Array(flat.buffer, flat.byteOffset, count * (WIDTH / 4))
  const n = new Uint32Array(needle.buffer.slice(needle.byteOffset, needle.byteOffset + WIDTH))
  for (let i = 0, w = 0; i < count; i++, w += 8) {
    if (words[w] === n[0] && words[w + 1] === n[1] && words[w + 2] === n[2] && words[w + 3] === n[3] &&
        words[w + 4] === n[4] && words[w + 5] === n[5] && words[w + 6] === n[6] && words[w + 7] === n[7]) return i
  }
  return -1
}

// The commitments as decimal strings, for Semaphore
export function toList(flat, count) {
  const out = new Array(count)
  for (let i = 0; i < count; i++) out[i] = BigInt('0x' + b4a.toString(flat.subarray(i * WIDTH, (i + 1) * WIDTH), 'hex')).toString()
  return out
}

// The first group on a board, its members in one flat buffer, and whether
// `commitment` is one of them
export async function readGroup(board, commitment) {
  let header = null
  for await (const { value } of board.bee.createReadStream({ gt: 'group/', lt: 'group0', limit: 1 })) header = value
  if (!header) return null

  const flat = new Uint8Array(header.count * WIDTH)
  let i = 0
  const prefix = 'member/' + header.id + '/'
  for await (const { value } of board.bee.createReadStream({ gt: prefix, lt: prefix + '~' })) {
    if (i >= header.count) break
    flat.set(b4a.from(value, 'hex'), i * WIDTH)
    i++
  }
  const count = i
  const member = !!commitment && indexOf(flat, count, commitmentBytes(commitment)) !== -1
  return { ...header, count, member, flat }
}

// Whether `root` is valid for any group on the board: one header and one
// root lookup per group, whatever the group's size
export async function validRoot(board, root) {
  for await (const { value } of board.bee.createReadStream({ gt: 'group/', lt: 'group0' })) {
    const entry = await board.bee.get(rootKey(value.id, root))
    if (entry && entry.value.epoch === value.epoch) return true
  }
  return false
}
