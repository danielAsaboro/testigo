// The bridge between the two tiers.
//
// Uploads come in on a TCP port bound to localhost. Tor's onion service
// forwards the seeder's .onion address to that port, so every incoming
// connection looks like 127.0.0.1 and the seeder never learns an uploader's
// IP. It also never logs the remote address, so a seized seeder has nothing
// to give.
//
// Accepted posts are then served to readers on ordinary Hyperswarm, where
// speed matters more than hiding.

import net from 'node:net'
import { EventEmitter } from 'node:events'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import b4a from 'b4a'
import { openChannel } from './protocol.js'
import { verifyPost } from './verify.js'

export class Seeder extends EventEmitter {
  // roots: group roots this seeder accepts posts from, as published by the
  //   groups' editors. A seeder only stores what it chose to vouch for.
  // swarm: a Hyperswarm instance for serving readers, or null for a seeder
  //   that only takes uploads (useful in tests and in the stem phase).
  constructor(dir, { roots = [], limit = 3, swarm = null, fetchTimeout = 5 * 60_000 } = {}) {
    super()
    this.store = new Corestore(dir)
    this.roots = new Set([...roots].map(String))
    this.limit = limit
    this.swarm = swarm
    this.fetchTimeout = fetchTimeout
    this.nullifiers = new Map()
    this.drives = new Map()
    this.sockets = new Set()
    this.server = net.createServer((socket) => this._onupload(socket))

    if (this.swarm) this.swarm.on('connection', (conn) => this.store.replicate(conn))
  }

  // Bind to localhost only. Tor's HiddenServicePort points here.
  async listen(port = 0, host = '127.0.0.1') {
    await new Promise((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(port, host, resolve)
    })
    return this.server.address()
  }

  // Editors published a new root, for example after removing a member.
  setRoots(roots) {
    this.roots = new Set([...roots].map(String))
  }

  _onupload(socket) {
    this.sockets.add(socket)
    socket.on('close', () => this.sockets.delete(socket))

    const stream = this.store.replicate(false)
    socket.pipe(stream).pipe(socket)
    socket.on('error', () => stream.destroy())
    stream.on('error', () => socket.destroy())

    const channel = openChannel(stream, {
      // Don't return the promise. Protomux corks the stream until a batch's
      // handlers settle, and _accept needs the stream to fetch the post.
      onoffer: ({ key }) => {
        this._onoffer(channel, key)
      }
    })
  }

  async _onoffer(channel, key) {
    const res = await this._accept(key).catch((err) => ({ stored: false, reason: err.message }))
    channel.result.send(res)
    this.emit(res.stored ? 'stored' : 'rejected', { key, reason: res.reason })
  }

  async _accept(key) {
    const id = b4a.toString(key, 'hex')
    if (this.drives.has(id)) return { stored: true, reason: null }

    const drive = new Hyperdrive(this.store.session(), key)
    await drive.ready()

    // Check the small files first, so spam costs us two blocks, not a video.
    const verdict = await verifyPost(drive, {
      roots: this.roots,
      limit: this.limit,
      nullifiers: this.nullifiers,
      timeout: this.fetchTimeout
    })

    if (!verdict.ok) {
      await drive.close()
      return { stored: false, reason: verdict.reason }
    }

    await drive.download('/').done()
    this.drives.set(id, drive)

    if (this.swarm) {
      // TODO(stem phase): forward to a random chain of other seeders and wait
      // a random delay before announcing, so the receiving seeder is not
      // always the first announcer. See docs/roadmap.md.
      this.swarm.join(drive.discoveryKey, { server: true, client: false })
    }

    return { stored: true, reason: null }
  }

  async close() {
    for (const socket of this.sockets) socket.destroy()
    await new Promise((resolve) => this.server.close(resolve))
    for (const drive of this.drives.values()) await drive.close()
    await this.store.close()
  }
}
