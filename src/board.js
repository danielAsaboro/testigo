// A seeder's public list of the posts it stored.
//
// Readers need somewhere to find post keys. Each seeder keeps a Hyperbee on
// its own core and appends one entry per post it accepted. A reader follows
// the boards of the seeders it trusts and merges them, so no single seeder is
// the feed. The board says only what is already public in the post itself;
// it never records where an upload came from.
//
// Keys sort newest first: 'post/' + (MAX - storedAt) + '/' + post key.

import Hyperbee from 'hyperbee'
import b4a from 'b4a'

const MAX = 9_999_999_999_999

export class Board {
  constructor(core) {
    this.bee = new Hyperbee(core, { keyEncoding: 'utf-8', valueEncoding: 'json' })
  }

  get key() {
    return this.bee.core.key
  }

  get discoveryKey() {
    return this.bee.core.discoveryKey
  }

  ready() {
    return this.bee.ready()
  }

  // entry: what the seeder learned from post.json and the proof check
  async add(postKey, entry) {
    const id = b4a.toString(postKey, 'hex')
    const storedAt = entry.storedAt || Date.now()
    const sortKey = 'post/' + String(MAX - storedAt).padStart(13, '0') + '/' + id
    await this.bee.put('by-key/' + id, sortKey)
    await this.bee.put(sortKey, { ...entry, key: id, storedAt })
  }

  async has(postKey) {
    return !!(await this.bee.get('by-key/' + b4a.toString(postKey, 'hex')))
  }

  // Newest first
  async list({ limit = 50 } = {}) {
    const out = []
    for await (const { value } of this.bee.createReadStream({ gt: 'post/', lt: 'post0', limit })) out.push(value)
    return out
  }

  close() {
    return this.bee.close()
  }
}
