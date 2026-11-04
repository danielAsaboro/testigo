// Checks a post the way every seeder and reader must: the proof covers this
// drive key and these exact post.json bytes, it was made against a group root
// the editors still publish, and its nullifier has not been spent on another
// post. Hypercore has already checked every block against the signed tree, so
// a passing post is "a vetted member published this, unchanged".

import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { verify as verifyAuthorship } from '@testigo/authorship'
import { POST_FILE, AUTHORSHIP_FILE } from './post.js'

export async function verifyPost(drive, { roots, limit, nullifiers, timeout = 30_000 } = {}) {
  // A drive opened by key starts at length 0. Ask peers for the latest length
  // before looking anything up, or every lookup misses.
  await drive.update({ wait: true })

  const raw = await drive.get(POST_FILE, { wait: true, timeout })
  const auth = await drive.get(AUTHORSHIP_FILE, { wait: true, timeout })
  if (!raw || !auth) return { ok: false, reason: 'post is incomplete', post: null }

  let post, authorship
  try {
    post = JSON.parse(b4a.toString(raw))
    authorship = JSON.parse(b4a.toString(auth))
  } catch {
    return { ok: false, reason: 'post is not valid JSON', post: null }
  }

  const res = await verifyAuthorship(authorship, {
    postKey: drive.key,
    contentHash: crypto.hash(raw),
    roots,
    limit,
    nullifiers
  })

  return { ...res, post, groupId: authorship.groupId, nullifier: authorship.proof && String(authorship.proof.nullifier) }
}

// Media hashes live in post.json, so the proof covers them too. Use this after
// a full download; for playback while downloading, Hypercore's per-block
// checks are what protect the viewer.
export async function verifyMedia(drive, post) {
  for (const m of post.media) {
    const buf = await drive.get(m.path, { wait: true })
    if (!buf || b4a.toString(crypto.hash(buf), 'hex') !== m.hash) return { ok: false, path: m.path }
  }
  return { ok: true, path: null }
}
