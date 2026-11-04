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
import Hyperbee from 'hyperbee'
import b4a from 'b4a'
import { openChannel } from './protocol.js'
import { verifyPost } from './verify.js'
import { Board } from './board.js'
import { validRoot } from './members.js'
import { NullifierSet } from '@testigo/authorship/nullifiers'
import { RECEIPT, witness } from './witness.js'
import { POST_FILE, AUTHORSHIP_FILE } from './post.js'

export class Seeder extends EventEmitter {
  // roots: group roots this seeder accepts posts from, as published by the
  //   groups' editors. A seeder only stores what it chose to vouch for.
  // swarm: a Hyperswarm instance for serving readers, or null for a seeder
  //   that only takes uploads (useful in tests and in the stem phase).
  // acceptUnproven: also store posts that carry no group proof, flagged as
  //   such on the board. iPads can't make Semaphore proofs yet (no
  //   WebAssembly under BareKit), so a development seeder turns this on.
  // maxUploads: uploads taken at once; the HyperDHT firewall refuses more
  constructor(dir, { roots = [], limit = 3, swarm = null, fetchTimeout = 5 * 60_000, acceptUnproven = false, maxUploads = 8 } = {}) {
    super()
    this.store = new Corestore(dir)
    this.roots = new Set([...roots].map(String))
    this.limit = limit
    this.swarm = swarm
    this.fetchTimeout = fetchTimeout
    this.nullifiers = new NullifierSet()
    this.drives = new Map()
    this.sockets = new Set()
    this.acceptUnproven = acceptUnproven
    this.board = new Board(this.store.get({ name: 'board' }))
    // Posts stored but not yet due on the board. A local core nobody else
    // knows the key of, so the schedule survives a restart without leaking.
    this.pending = new Hyperbee(this.store.get({ name: 'pending' }), { keyEncoding: 'utf-8', valueEncoding: 'json' })
    this.witness = this.store.get({ name: 'witness', valueEncoding: RECEIPT })
    this.maxUploads = maxUploads
    this.uploads = new Set()
    this.timers = new Set()
    this.server = net.createServer((socket) => this._onupload(socket))

    // Peers on the swarm can read the board and stored posts, and offer a
    // post directly. A direct offer is not anonymous: it's for readers that
    // re-share and for development, while real reports come in over Tor.
    if (this.swarm) {
      this.swarm.on('connection', (conn) => {
        const stream = this.store.replicate(conn)
        this._attach(stream)
        this.emit('peer', stream)
      })
    }
  }

  async ready() {
    await this.board.ready()
    await this.pending.ready()
    await this.witness.ready()
    if (this.swarm) {
      this.swarm.join(this.board.discoveryKey, { server: true, client: false })
      await this._listenForUploads()
    }
    await this.board.bee.put('meta/witness', b4a.toString(this.witness.key, 'hex'))

    // After a restart, serve everything already on the board again, and
    // put back the timers for posts that aren't due yet
    const day = Math.floor(Date.now() / 86_400_000)
    for (const entry of await this.board.list({ limit: 10_000 })) {
      const drive = await this._serve(b4a.from(entry.key, 'hex'))
      // Spent nullifiers come back from the last two days of the board, so a
      // restart can't be used to post twice in one slot
      const storedDay = Math.floor(entry.storedAt / 86_400_000)
      if (entry.nullifier && storedDay >= day - 1) this.nullifiers.set(entry.nullifier, drive.key, storedDay)
      // Posts stored before the witness log existed get a receipt now
      if (entry.witness === undefined) await this.board.add(drive.key, { ...entry, witness: await witness(this.witness, drive, entry.storedAt) })
    }
    for await (const { key, value } of this.pending.createReadStream()) this._schedule(key, value)
  }

  // Phones upload straight to this seeder's HyperDHT key: no topic to
  // announce or look up, Noise-encrypted, holepunched through NATs. The key
  // is derived from the store, so it survives restarts, and is published on
  // the board as meta/upload. The firewall turns uploads away while the
  // seeder is busy, before any handshake work is spent on them.
  async _listenForUploads() {
    const keyPair = await this.store.createKeyPair('upload')
    this.uploadServer = this.swarm.dht.createServer(
      { firewall: () => this.uploads.size >= this.maxUploads },
      (socket) => {
        this.uploads.add(socket)
        socket.once('close', () => this.uploads.delete(socket))
        socket.on('error', () => {})
        this._attach(this.store.replicate(socket))
      }
    )
    await this.uploadServer.listen(keyPair)
    await this.board.bee.put('meta/upload', b4a.toString(keyPair.publicKey, 'hex'))
  }

  async _serve(key) {
    const id = b4a.toString(key, 'hex')
    let drive = this.drives.get(id)
    if (!drive) {
      drive = new Hyperdrive(this.store.session(), key)
      await drive.ready()
      this.drives.set(id, drive)
    }
    if (this.swarm) this.swarm.join(drive.discoveryKey, { server: true, client: false })
    return drive
  }

  // Lists the post on the board when it's due, and only then serves it
  _schedule(id, entry) {
    const publish = async () => {
      this.timers.delete(timer)
      if (this.closing) return
      await this.board.add(b4a.from(id, 'hex'), { ...entry, storedAt: Date.now() })
      await this.pending.del(id)
      await this._serve(b4a.from(id, 'hex'))
      this.emit('published', { key: id })
    }
    const timer = setTimeout(() => publish().catch(() => {}), Math.max(0, entry.publishAt - Date.now()))
    this.timers.add(timer)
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
    this._attach(stream)
  }

  _attach(stream) {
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

    this.nullifiers.prune(Math.floor(Date.now() / 86_400_000) - 1)
    // Check the small files first, so spam costs us two blocks, not a video.
    const verdict = await this._check(drive)

    if (!verdict.ok) {
      await drive.close()
      return { stored: false, reason: verdict.reason }
    }

    await drive.download('/').done()
    this.drives.set(id, drive)
    // A signed receipt for exactly this version, before anything is public
    const receipt = await witness(this.witness, drive)

    // TODO(stem phase): forward to a random chain of other seeders before
    // announcing, so the receiving seeder is not always the first announcer.
    // See docs/roadmap.md.
    const { what, where = null, region = null, when = null, tags = [], media = [], parent = null, publishAfter = 0 } = verdict.post
    const entry = { what, where, region, when, tags, media, parent, groupId: verdict.groupId || null, proof: verdict.proof, nullifier: verdict.nullifier || null, witness: receipt }

    // The author asked for a delay so the posting time doesn't point to
    // them. The seeder holds it; the phone can wipe its copy right away.
    if (publishAfter > Date.now()) {
      const pending = { ...entry, publishAt: Math.min(publishAfter, Date.now() + 24 * 60 * 60_000) }
      await this.pending.put(id, pending)
      this._schedule(id, pending)
      return { stored: true, reason: null }
    }

    await this._serve(key)
    await this.board.add(key, entry)
    return { stored: true, reason: null }
  }

  async _check(drive) {
    await drive.update({ wait: true })
    if (this.acceptUnproven && !(await drive.exists(AUTHORSHIP_FILE))) {
      const raw = await drive.get(POST_FILE, { wait: true, timeout: this.fetchTimeout })
      if (!raw) return { ok: false, reason: 'post is incomplete' }
      try {
        return { ok: true, proof: false, post: JSON.parse(b4a.toString(raw)), groupId: null }
      } catch {
        return { ok: false, reason: 'post is not valid JSON' }
      }
    }
    const verdict = await verifyPost(drive, {
      // Fixed roots (tests, other groups) or any valid root on this board
      roots: async (root) => this.roots.has(root) || (await validRoot(this.board, root)),
      limit: this.limit,
      nullifiers: this.nullifiers,
      timeout: this.fetchTimeout
    })
    return { ...verdict, proof: verdict.ok }
  }

  async close() {
    this.closing = true
    for (const timer of this.timers) clearTimeout(timer)
    if (this.uploadServer) await this.uploadServer.close()
    for (const socket of this.sockets) socket.destroy()
    await new Promise((resolve) => this.server.close(resolve))
    for (const drive of this.drives.values()) await drive.close()
    await this.board.close()
    await this.pending.close()
    await this.witness.close()
    await this.store.close()
  }
}
