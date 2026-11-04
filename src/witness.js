// A seeder's witness log: a plain Hypercore, one receipt per stored post.
//
// A receipt pins the exact version the seeder stored: the length and Merkle
// tree hash of both cores of the post's drive (its Hyperbee index and its
// blobs), and when it was stored. The seeder's core signs every append, so a
// reader holding a receipt can check, on its own copy, that the post is the
// same bytes the seeder vouched for at that time, and that nobody holding
// the post key appended to it later.

import c from 'compact-encoding'
import b4a from 'b4a'

const receipt = {
  preencode(state, m) {
    c.fixed32.preencode(state, m.postKey)
    c.uint.preencode(state, m.dbLength)
    c.fixed32.preencode(state, m.dbHash)
    c.uint.preencode(state, m.blobsLength)
    c.fixed32.preencode(state, m.blobsHash)
    c.uint.preencode(state, m.storedAt)
  },
  encode(state, m) {
    c.fixed32.encode(state, m.postKey)
    c.uint.encode(state, m.dbLength)
    c.fixed32.encode(state, m.dbHash)
    c.uint.encode(state, m.blobsLength)
    c.fixed32.encode(state, m.blobsHash)
    c.uint.encode(state, m.storedAt)
  },
  decode(state) {
    return {
      postKey: c.fixed32.decode(state),
      dbLength: c.uint.decode(state),
      dbHash: c.fixed32.decode(state),
      blobsLength: c.uint.decode(state),
      blobsHash: c.fixed32.decode(state),
      storedAt: c.uint.decode(state)
    }
  }
}

export const RECEIPT = receipt

// The version of a drive, as a receipt records it
export async function versionOf(drive) {
  const blobs = await drive.getBlobs()
  return {
    dbLength: drive.core.length,
    dbHash: await drive.core.treeHash(),
    blobsLength: blobs.core.length,
    blobsHash: await blobs.core.treeHash()
  }
}

export async function witness(core, drive, storedAt = Date.now()) {
  const v = await versionOf(drive)
  const { length } = await core.append({ postKey: drive.key, ...v, storedAt })
  return length - 1
}

// { ok, storedAt, reason } for a drive against the receipt at seq
export async function checkReceipt(core, seq, drive, { timeout = 15_000 } = {}) {
  const r = await core.get(seq, { wait: true, timeout })
  if (!r) return { ok: false, reason: 'No receipt from the seeder' }
  if (!b4a.equals(r.postKey, drive.key)) return { ok: false, reason: 'Receipt is for another post' }
  const v = await versionOf(drive)
  if (v.dbLength !== r.dbLength || v.blobsLength !== r.blobsLength) return { ok: false, reason: 'Changed since the seeder stored it', storedAt: r.storedAt }
  if (!b4a.equals(v.dbHash, r.dbHash) || !b4a.equals(v.blobsHash, r.blobsHash)) return { ok: false, reason: 'Doesn’t match what the seeder stored', storedAt: r.storedAt }
  return { ok: true, storedAt: r.storedAt, reason: null }
}
