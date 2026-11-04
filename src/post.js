// A post is its own Hyperdrive in its own throwaway Corestore.
//
// A fresh Corestore picks a random primary key, so every post is signed by a
// key that exists nowhere else. Nothing links two posts from the same phone.
// Once a seeder has stored the post, wipe() deletes the store, and with it the
// only copy of the secret key.
//
// Layout inside the drive:
//   /post.json        the report: structured fields plus a hash of each file
//   /authorship.json  the Semaphore proof over the drive key and post.json
//   /media/<name>     cleaned media

import { rm } from '#fs/promises'
import { pipelinePromise, Transform } from 'streamx'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import crypto from 'hypercore-crypto'
import sodium from 'sodium-universal'
import b4a from 'b4a'

export const POST_FILE = '/post.json'
export const AUTHORSHIP_FILE = '/authorship.json'

export class Post {
  constructor(dir, store, drive) {
    this.dir = dir
    this.store = store
    this.drive = drive
    this.media = []
    this.contentHash = null
  }

  static async create(dir) {
    const store = new Corestore(dir)
    const drive = new Hyperdrive(store)
    await drive.ready()
    return new Post(dir, store, drive)
  }

  get key() {
    return this.drive.key
  }

  // Streams the file into the drive, so a 400 MB video never sits in memory.
  // Pass media that has already been through media.js.
  async addMedia(name, readable, { type = 'application/octet-stream' } = {}) {
    if (this.contentHash) throw new Error('Post is sealed')
    if (!/^[\w.-]+$/.test(name)) throw new Error('Media names may only use letters, digits, dot, dash and underscore')

    const path = '/media/' + name
    const hasher = new StreamHasher()
    await pipelinePromise(readable, hasher, this.drive.createWriteStream(path))

    this.media.push({ path, type, size: hasher.size, hash: hasher.digest() })
  }

  // For media already in memory, as on a phone
  async addMediaBuffer(name, buf, { type = 'application/octet-stream' } = {}) {
    if (this.contentHash) throw new Error('Post is sealed')
    if (!/^[\w.-]+$/.test(name)) throw new Error('Media names may only use letters, digits, dot, dash and underscore')
    const path = '/media/' + name
    await this.drive.put(path, buf)
    this.media.push({ path, type, size: buf.byteLength, hash: b4a.toString(crypto.hash(buf), 'hex') })
  }

  // Writes post.json and returns the hash the authorship proof must cover.
  // Fields are structured on purpose: free prose identifies its writer.
  // parent: the key of the post this one corroborates, if any
  // publishAfter: ms since epoch; seeders hold the post off their boards until then
  async seal({ what, where = null, region = null, when = null, tags = [], parent = null, publishAfter = 0 }) {
    if (this.contentHash) throw new Error('Post is already sealed')

    const post = { version: 1, what, where, region, when, tags, parent, publishAfter, media: this.media }
    const buf = b4a.from(JSON.stringify(post))

    await this.drive.put(POST_FILE, buf)
    this.contentHash = crypto.hash(buf)
    return { key: this.key, contentHash: this.contentHash }
  }

  async sign(authorship) {
    if (!this.contentHash) throw new Error('Seal the post before signing it')
    await this.drive.put(AUTHORSHIP_FILE, b4a.from(JSON.stringify(authorship)))
  }

  async close() {
    await this.drive.close()
    await this.store.close()
  }

  // Deletes the throwaway store. Call it after a seeder answered "stored".
  async wipe() {
    await this.close()
    await rm(this.dir, { recursive: true, force: true })
  }
}

class StreamHasher extends Transform {
  constructor() {
    super()
    this.size = 0
    this.state = b4a.alloc(sodium.crypto_generichash_STATEBYTES)
    sodium.crypto_generichash_init(this.state, null, 32)
  }

  _transform(chunk, cb) {
    this.size += chunk.byteLength
    sodium.crypto_generichash_update(this.state, chunk)
    cb(null, chunk)
  }

  digest() {
    const out = b4a.alloc(32)
    sodium.crypto_generichash_final(this.state, out)
    return b4a.toString(out, 'hex')
  }
}
