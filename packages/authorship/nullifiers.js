// Spent nullifiers, as two parallel flat arrays (a structure of arrays):
// nullifiers sorted as 32-byte big-endian values, and the post key that spent
// each one at the same index. Lookup is a binary search over contiguous
// memory, with no hash table and no object per entry. The get/set API matches
// a Map, so verify() and check() take either.
//
// Proofs are only accepted for today and yesterday (fields.js inWindow), so
// prune() drops what's older and the arrays stay a few days of posts long.

import b4a from 'b4a'

const W = 32

export class NullifierSet {
  constructor(capacity = 64) {
    this.keys = new Uint8Array(capacity * W)
    this.posts = new Uint8Array(capacity * W)
    this.dates = new Uint32Array(capacity)
    this.count = 0
  }

  get size() {
    return this.count
  }

  static bytes(nullifier) {
    return b4a.from(BigInt(nullifier).toString(16).padStart(W * 2, '0'), 'hex')
  }

  // Compares slot i with needle in place: no subarray objects per probe
  _cmp(i, needle) {
    const k = this.keys
    for (let o = i * W, j = 0; j < W; j++) {
      const d = k[o + j] - needle[j]
      if (d !== 0) return d
    }
    return 0
  }

  // First index whose nullifier is >= needle
  _search(needle) {
    let lo = 0
    let hi = this.count
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (this._cmp(mid, needle) < 0) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  get(nullifier) {
    const needle = NullifierSet.bytes(nullifier)
    const i = this._search(needle)
    if (i < this.count && this._cmp(i, needle) === 0) return this.posts.subarray(i * W, i * W + W)
    return undefined
  }

  // date: days since the epoch, for prune()
  set(nullifier, postKey, date = Math.floor(Date.now() / 86_400_000)) {
    const needle = NullifierSet.bytes(nullifier)
    const i = this._search(needle)
    if (i < this.count && this._cmp(i, needle) === 0) return this
    if (this.count * W === this.keys.byteLength) this._grow()
    // Shift the tail one slot right in all three arrays, then write slot i
    this.keys.copyWithin((i + 1) * W, i * W, this.count * W)
    this.posts.copyWithin((i + 1) * W, i * W, this.count * W)
    this.dates.copyWithin(i + 1, i, this.count)
    this.keys.set(needle, i * W)
    this.posts.set(postKey, i * W)
    this.dates[i] = date
    this.count++
    return this
  }

  // Drops nullifiers recorded before `before` (days since the epoch),
  // compacting all three arrays in one pass
  prune(before) {
    let w = 0
    for (let r = 0; r < this.count; r++) {
      if (this.dates[r] < before) continue
      if (w !== r) {
        this.keys.copyWithin(w * W, r * W, r * W + W)
        this.posts.copyWithin(w * W, r * W, r * W + W)
        this.dates[w] = this.dates[r]
      }
      w++
    }
    this.count = w
  }

  _grow() {
    const keys = new Uint8Array(this.keys.byteLength * 2)
    const posts = new Uint8Array(this.posts.byteLength * 2)
    const dates = new Uint32Array(this.dates.length * 2)
    keys.set(this.keys)
    posts.set(this.posts)
    dates.set(this.dates)
    this.keys = keys
    this.posts = posts
    this.dates = dates
  }
}
