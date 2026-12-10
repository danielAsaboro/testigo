// Everything a phone does on the network, in one class that runs the same in
// Node (tests) and in the iPad's Bare worklet.
//
// - join(invite): make a Semaphore identity, send its commitment to the
//   editors over the board's topic, and follow their board.
// - feed(): the posts on every followed board, newest first.
// - open(key): fetch a post's drive and run the four checks the verify
//   screen shows. Nothing is cached between opens.
// - seed(key, on): keep a copy and serve it to others ("Keep a copy").
// - publish(draft): build the post in a throwaway store, prove membership,
//   offer it to the editors' seeder and wipe the store once it's stored.
//
// Making a proof needs WebAssembly, which iOS turns off for the worklet, so
// the caller passes `prove`. On the iPad it asks a hidden WebView.
//
// Two ways onto the network, chosen once, when the phone is made:
//
// - tor: { socksPort, socksHost }. Everything goes through that SOCKS port to
//   the seeder's onion address: reading the board, joining, opening posts and
//   sending reports. No Hyperswarm or HyperDHT node is ever created, so there
//   is nothing that could announce or look anything up from this phone's own
//   address. This is the only mode a person at risk should use.
// - no tor: reading uses Hyperswarm, which shows peers and the DHT this
//   phone's address and the boards it follows. Sending a report is then
//   refused unless `allowDirect` is set, which is for development.
//
// The member's secret, the followed boards and today's report count are kept
// sealed in dir/vault (src/vault.js). With PINs set the phone starts locked:
// it knows nothing and connects to nothing until unlock(pin). The duress PIN
// deletes dir.

import { EventEmitter } from '#events'
import fs from '#fs'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import Hyperswarm from 'hyperswarm'
import DHT from 'hyperdht'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { Identity } from '@semaphore-protocol/identity'
import { check } from '@testigo/authorship/check'
import { dailyScope, postMessage, today } from '@testigo/authorship/fields'
import { NullifierSet } from '@testigo/authorship/nullifiers'
import { Board } from './board.js'
import { readGroup, toList, validRoot } from './members.js'
import { RECEIPT, checkReceipt } from './witness.js'
import { decodeInvite, openJoinChannel, parseOnion } from './join.js'
import { connectViaSocks } from './tor.js'
import { uploadPost } from './uploader.js'
import { Vault } from './vault.js'
import { openChannel } from './protocol.js'
import { Post, POST_FILE, AUTHORSHIP_FILE } from './post.js'

export class Phone extends EventEmitter {
  // minGroup: publish() refuses below this many members unless the draft
  //   says allowSmallGroup. A proof hides you among the group and no further.
  // vaultKey: 32 bytes from the device's keychain that seal the saved state
  // pinCost: Argon2id cost for PINs (src/vault.js)
  constructor(dir, { bootstrap, prove, tor = null, allowDirect = false, minGroup = 5, vaultKey = null, pinCost } = {}) {
    super()
    this.dir = dir
    this.prove = prove
    this.tor = tor
    this.allowDirect = allowDirect
    this.minGroup = minGroup
    this.vault = new Vault(dir + '/vault', { deviceKey: vaultKey, cost: pinCost })
    this.store = new Corestore(dir + '/store')
    this.swarm = tor ? null : new Hyperswarm({ bootstrap })
    this.link = null // tor: the one stream to the seeder that reading goes over
    this._linking = null
    this.bootstrap = bootstrap
    this.boards = new Map()
    this.seeding = new Map()
    this.nullifiers = new NullifierSet()
    this.state = { member: null, boards: [], onion: null, slots: { date: null, used: 0 } }
    if (this.swarm) {
      this.swarm.on('connection', (conn) => this._onconnection(conn))
      this.swarm.on('update', () => this.emit('peers', this.swarm.connections.size))
    }
    this._joins = new Set()
    this._cover = null
  }

  get peers() {
    return this.swarm ? this.swarm.connections.size : this.link ? 1 : 0
  }

  async ready() {
    fs.mkdirSync(this.dir, { recursive: true })
    const { status, state } = this.vault.load()
    if (status === 'locked') return
    if (status === 'open') return this._load(state)

    // A state.json from before the vault: seal it and remove the plain copy.
    // Its PIN hashes can't be carried over, so the PINs have to be set again.
    try {
      const { pins, ...old } = JSON.parse(fs.readFileSync(this.dir + '/state.json', 'utf8'))
      this.state = { ...this.state, ...old }
      this._save()
      fs.rmSync(this.dir + '/state.json', { force: true })
    } catch {}
    await this._load(this.state)
  }

  get locked() {
    return this.vault.locked
  }

  // 'unlock', 'duress' or 'wrong'. On 'unlock' the phone loads its state and
  // goes online; on 'duress' the caller erases.
  async unlock(pin) {
    if (!this.vault.hasPins) return 'unlock'
    const { result, state } = this.vault.unlock(pin)
    if (result === 'unlock' && !this._loaded) await this._load(state)
    return result
  }

  async _load(state) {
    this._loaded = true
    this.state = { ...this.state, ...state }
    // States saved before the commitment was stored alongside the identity
    if (this.state.member && !this.state.commitment) {
      this.state.commitment = String(Identity.import(this.state.member).commitment)
      this._save()
    }
    for (const hex of this.state.boards) await this.follow(hex)
  }

  get joined() {
    return !!this.state.member && this.state.boards.length > 0
  }

  _save() {
    fs.mkdirSync(this.dir, { recursive: true })
    this.vault.save(this.state)
  }

  _onconnection(conn) {
    const stream = this.store.replicate(conn)
    for (const join of this._joins) join(stream)
  }

  // tor: opens the reading stream to the seeder if it isn't up. One circuit,
  // kept apart from every upload's (see `isolate` in tor.js).
  _link() {
    if (this.link) return Promise.resolve(this.link)
    if (this._linking) return this._linking
    const onion = parseOnion(this.state.onion)
    if (!onion) return Promise.reject(new Error('This group’s seeder has no onion address'))
    this._linking = (async () => {
      const socket = await connectViaSocks(onion.host, onion.port, { ...this.tor, isolate: 'read' })
      const stream = this.store.replicate(true)
      socket.pipe(stream).pipe(socket)
      const drop = () => {
        socket.destroy()
        stream.destroy()
        if (this.link !== stream) return
        this.link = null
        this.emit('peers', 0)
      }
      for (const s of [socket, stream]) s.on('error', drop).on('close', drop)
      this.link = stream
      for (const join of this._joins) join(stream)
      this.emit('peers', 1)
      return stream
    })().finally(() => {
      this._linking = null
    })
    return this._linking
  }

  // Resolves once peers for a core have been looked for, however that is done
  _find(discoveryKey, done, { server = false } = {}) {
    if (!this.swarm) return void this._link().then(done, done)
    const discovery = this.swarm.join(discoveryKey, { server, client: true })
    this.swarm.flush().then(done, done)
    return discovery
  }

  // Follows a board and keeps its posts fresh
  async follow(hex) {
    if (this.boards.has(hex)) return this.boards.get(hex)
    const board = new Board(this.store.get({ key: b4a.from(hex, 'hex') }))
    await board.ready()
    this.boards.set(hex, board)
    // update({ wait: true }) waits until the first lookup for peers is done
    board.discovery = this._find(board.discoveryKey, board.bee.core.findingPeers())
    board.bee.core.on('append', () => this.emit('feed'))
    if (!this.state.boards.includes(hex)) {
      this.state.boards.push(hex)
      this._save()
    }
    return board
  }

  async join(code, { timeout = 60_000 } = {}) {
    const invite = decodeInvite(code)
    if (!invite) throw new Error('This isn’t a Testigo invite')
    const member = this.state.member ? Identity.import(this.state.member) : new Identity(crypto.randomBytes(32))
    const commitment = String(member.commitment)
    const hex = b4a.toString(invite.boardKey, 'hex')
    if (invite.onion) {
      this.state.onion = invite.onion.host + ':' + invite.onion.port
      this._save()
    }
    if (this.tor && !this.state.onion) throw new Error('This invite has no onion address, and this phone only connects over Tor')
    const board = await this.follow(hex)
    // The editors' node may have restarted since this phone last saw it, and
    // Hyperswarm only looks a topic up again every few minutes: keep looking
    // until they answer
    const look = () => (this.swarm ? board.discovery.refresh({ client: true, server: false }) : this._link()).catch(() => {})
    look()
    const looking = setInterval(look, 3000)

    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(new Error('Couldn’t reach the editors')), timeout)
      const done = (err, value) => {
        clearTimeout(timer)
        clearInterval(looking)
        this._joins.delete(attach)
        err ? reject(err) : resolve(value)
      }
      const attach = (stream) => {
        const channel = openJoinChannel(stream, { onanswer: (a) => done(null, a) })
        if (channel) channel.request.send({ token: invite.token, commitment })
      }
      this._joins.add(attach)
      if (this.swarm) for (const conn of this.swarm.connections) attach(this.store.replicate(conn))
      else if (this.link) attach(this.link)
    })
    if (!res.ok) throw new Error(res.reason)

    this.state.member = member.export()
    this.state.commitment = commitment
    this._save()
    // The editors answer once their board lists this member; wait until
    // this phone has caught up to that version
    for (let i = 0; i < 50; i++) {
      await board.bee.core.update({ wait: true })
      const group = await this.group()
      if (group && group.member) return group
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    return this.group()
  }

  // The group of the first followed board, with this member's standing
  // (src/members.js: members come back as one flat buffer, never a list)
  async group() {
    for (const board of this.boards.values()) {
      const g = await readGroup(board, this.commitment)
      if (g) return g
    }
    return null
  }

  // Saved with the identity at join, so nothing re-derives it per read
  get commitment() {
    return this.state.commitment || null
  }

  // Whether a root is valid on any followed board (src/members.js)
  async validRoot(root) {
    for (const board of this.boards.values()) if (await validRoot(board, root)) return true
    return false
  }


  // Looks every followed board up again, for pull to refresh
  async refresh() {
    if (!this.swarm) return void (await this._link().catch(() => {}))
    await Promise.all([...this.boards.values()].map((b) => b.discovery.refresh({ client: true, server: false }).catch(() => {})))
    await this.swarm.flush()
  }

  async feed({ limit = 50 } = {}) {
    const seen = new Map()
    for (const board of this.boards.values()) {
      await board.bee.core.update({ wait: true }).catch(() => {})
      for (const entry of await board.list({ limit })) if (!seen.has(entry.key)) seen.set(entry.key, entry)
    }
    return [...seen.values()].sort((a, b) => b.storedAt - a.storedAt)
  }

  async _drive(hex, { server = false } = {}) {
    const drive = new Hyperdrive(this.store.session(), b4a.from(hex, 'hex'))
    await drive.ready()
    this._find(drive.discoveryKey, drive.findingPeers(), { server })
    await drive.update({ wait: true })
    return drive
  }

  // Returns the post, its media bytes and the four checks
  async open(hex, { timeout = 30_000 } = {}) {
    const drive = await this._drive(hex)
    try {
      const raw = await drive.get(POST_FILE, { wait: true, timeout })
      if (!raw) throw new Error('No peer has this post right now')
      const post = JSON.parse(b4a.toString(raw))

      const media = []
      let unchanged = true
      for (const m of post.media) {
        const buf = await drive.get(m.path, { wait: true, timeout: 120_000 })
        const ok = !!buf && b4a.toString(crypto.hash(buf), 'hex') === m.hash
        if (!ok) unchanged = false
        media.push({ ...m, ok, data: buf })
      }

      const auth = await drive.get(AUTHORSHIP_FILE, { wait: true, timeout }).catch(() => null)
      let group = { ok: false, reason: 'No group proof' }
      let authorship = null
      if (auth) {
        authorship = JSON.parse(b4a.toString(auth))
        group = await check(authorship, {
          postKey: drive.key,
          contentHash: crypto.hash(raw),
          roots: (root) => this.validRoot(root),
          nullifiers: this.nullifiers
        })
      }

      const witnessed = await this._witnessed(hex, drive)

      // Hypercore checked every block against the drive key's signature on
      // the way in, so a post that loaded at all is signed by its key.
      const checks = [
        { id: 'signed', ok: true },
        { id: 'unchanged', ok: unchanged },
        { id: 'witnessed', ok: witnessed.ok, reason: witnessed.reason, storedAt: witnessed.storedAt },
        { id: 'group', ok: group.ok, reason: group.reason, groupId: authorship && authorship.groupId }
      ]
      // Copies: the peers serving this drive right now, plus this phone's own
      const copies = drive.core.peers.length + (this.seeding.has(hex) ? 1 : 0)
      return { key: hex, post, media, checks, copies }
    } finally {
      if (!this.seeding.has(hex)) await drive.close()
    }
  }

  // The first image of a post, for a feed card: the path and hash come from
  // the board entry, so only that one blob is fetched, never post.json, the
  // proof or the other media
  async thumb(hex, { timeout = 30_000 } = {}) {
    let image = null
    for (const board of this.boards.values()) {
      const sortKey = await board.bee.get('by-key/' + hex)
      const entry = sortKey && (await board.bee.get(sortKey.value))
      image = entry && entry.value.media.find((m) => m.type.startsWith('image/'))
      if (image) break
    }
    if (!image) return null
    const drive = await this._drive(hex)
    try {
      const data = await drive.get(image.path, { wait: true, timeout })
      if (!data || b4a.toString(crypto.hash(data), 'hex') !== image.hash) return null
      return { type: image.type, data }
    } finally {
      if (!this.seeding.has(hex)) await drive.close()
    }
  }

  // Finds the board entry for this post and checks the seeder's receipt
  // (src/witness.js) against this phone's copy
  async _witnessed(hex, drive) {
    for (const board of this.boards.values()) {
      const sortKey = await board.bee.get('by-key/' + hex)
      if (!sortKey) continue
      const entry = await board.bee.get(sortKey.value)
      const witnessKey = await board.bee.get('meta/witness')
      if (!entry || entry.value.witness === undefined || !witnessKey) break
      // A session per check; Corestore shares the one underlying core
      const core = this.store.get({ key: b4a.from(witnessKey.value, 'hex'), valueEncoding: RECEIPT })
      try {
        await core.ready()
        return await checkReceipt(core, entry.value.witness, drive)
      } finally {
        await core.close()
      }
    }
    return { ok: false, reason: 'No seeder has witnessed this post', storedAt: null }
  }

  async seed(hex, on = true) {
    if (on && !this.seeding.has(hex)) {
      // Announce right away and fetch the rest in the background, so the
      // switch answers at once even on a slow link. Over Tor the copy is
      // kept but not announced: serving it would need this phone's address.
      const drive = new Hyperdrive(this.store.session(), b4a.from(hex, 'hex'))
      await drive.ready()
      // Keep our own discovery session: open() joins the same topic, and
      // swarm.leave(topic) would switch that off too. Destroying just this
      // session stops announcing and leaves any other session looking.
      drive.discovery = this._find(drive.discoveryKey, drive.findingPeers(), { server: true })
      this.seeding.set(hex, drive)
      drive.download('/').done().catch(() => {})
    } else if (!on && this.seeding.has(hex)) {
      const drive = this.seeding.get(hex)
      this.seeding.delete(hex)
      if (drive.discovery) await drive.discovery.destroy()
      await drive.close()
    }
    return this.seeding.has(hex)
  }

  // draft: { what, where, region, when, tags, parent, media: [{ name, type, data }] }
  // onstage(name, detail) reports progress for the sending screen.
  async publish(draft, { onstage = () => {}, timeout = 120_000 } = {}) {
    if (!this.state.member) throw new Error('Join a group first')
    const group = await this.group()
    if (!group || !group.member) throw new Error('The editors haven’t added you yet')
    if (group.count < this.minGroup && !draft.allowSmallGroup) {
      const err = new Error(`Only ${group.count} ${group.count === 1 ? 'person is' : 'people are'} in this group. A report from so few is easy to trace back.`)
      err.code = 'SMALL_GROUP'
      throw err
    }

    const date = today()
    if (this.state.slots.date !== date) this.state.slots = { date, used: 0 }
    const slot = this.state.slots.used
    if (slot >= group.dailyLimit) throw new Error('No reports left today')

    const dir = this.dir + '/outbox-' + b4a.toString(crypto.randomBytes(8), 'hex')
    const post = await Post.create(dir)
    try {
      onstage('clean')
      for (const m of draft.media) await post.addMediaBuffer(m.name, m.data, { type: m.type })
      const { allowSmallGroup, delay, ...fields } = draft
      const { key, contentHash } = await post.seal(fields)

      onstage('prove')
      const proof = await this.prove({
        member: this.state.member,
        commitments: toList(group.flat, group.count),
        message: String(postMessage(key, contentHash)),
        scope: String(dailyScope(group.id, date, slot))
      })
      await post.sign({ version: 1, groupId: group.id, date, slot, proof })

      onstage('connect')
      const res = await this._offer(post, [...this.boards.values()][0], { timeout, onstage, delay: publishDelay(draft.delay) })
      if (!res.stored) throw new Error(res.reason || 'The seeder refused the report')

      this.state.slots.used++
      this._save()
      onstage('wipe')
      return { key: b4a.toString(key, 'hex') }
    } finally {
      await post.wipe()
    }
  }

  // Over Tor: a fresh circuit to the seeder's onion for this one upload.
  //
  // Without Tor, and only with allowDirect: straight to the seeder's HyperDHT
  // key (meta/upload on its board) from a one-off DHT node and a fresh
  // keypair. No topic is announced or looked up and the connection is
  // Noise-encrypted, but the seeder and the DHT see this phone's address.
  async _offer(post, board, { timeout, onstage, delay = 0, cover = false }) {
    if (this.tor) {
      const onion = parseOnion(this.state.onion)
      if (!onion) throw new Error('This group’s seeder has no onion address')
      const isolate = b4a.toString(crypto.randomBytes(16), 'hex')
      const connect = async () => {
        const socket = await connectViaSocks(onion.host, onion.port, { ...this.tor, isolate })
        onstage('upload')
        return socket
      }
      return uploadPost(post, { connect, delay, cover, timeout })
    }
    if (!this.allowDirect) throw new Error('Reports are only sent over Tor, and Tor isn’t running on this phone')

    const meta = await board.bee.get('meta/upload', { wait: true, timeout })
    if (!meta) throw new Error('This group’s seeder takes no uploads')
    const dht = new DHT({ bootstrap: this.bootstrap })
    try {
      const socket = dht.connect(b4a.from(meta.value, 'hex'), { keyPair: DHT.keyPair() })
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Couldn’t reach a seeder')), timeout)
        socket.once('error', (err) => {
          clearTimeout(timer)
          reject(new Error(err.code === 'PEER_CONNECTION_FAILED' ? 'The seeder is busy or offline' : 'Couldn’t reach a seeder'))
        })
        socket.once('open', () => onstage('upload'))
        const stream = post.store.replicate(socket)
        const channel = openChannel(stream, {
          onresult: (r) => {
            clearTimeout(timer)
            resolve(r)
          }
        })
        channel.offer.send({ key: post.key, delay, cover })
      })
    } finally {
      await dht.destroy()
    }
  }

  // Sends one decoy now (Post.cover). To anyone watching the line it is a
  // report being sent.
  async cover({ timeout = 120_000 } = {}) {
    const board = [...this.boards.values()][0]
    if (!board || (!this.tor && !this.allowDirect)) return false
    const post = await Post.cover(this.dir + '/outbox-' + b4a.toString(crypto.randomBytes(8), 'hex'))
    try {
      await this._offer(post, board, { timeout, onstage: () => {}, cover: true })
      return true
    } catch {
      return false
    } finally {
      await post.wipe()
    }
  }

  // Keeps sending decoys at random times, `mean` ms apart on average and
  // memoryless, so the next one is as likely in any minute as in any other.
  // With every member doing this, an upload seen leaving a phone no longer
  // means a report was filed.
  startCover({ mean = 6 * 60 * 60_000 } = {}) {
    this.stopCover()
    const next = () => {
      this._cover = setTimeout(async () => {
        if (this.joined) await this.cover()
        if (this._cover) next()
      }, -Math.log(1 - Math.random()) * mean)
    }
    next()
  }

  stopCover() {
    if (this._cover) clearTimeout(this._cover)
    this._cover = null
  }

  // Seals the state under the two PINs (src/vault.js)
  setPins({ unlock, duress }) {
    this.vault.setPins({ unlock, duress }, this.state)
  }

  get hasPins() {
    return this.vault.hasPins
  }

  // 'unlock', 'duress' or 'wrong'
  checkPin(pin) {
    return this.unlock(pin)
  }

  // Reports this member can still send today
  async slotsLeft() {
    const group = await this.group()
    const used = this.state.slots.date === today() ? this.state.slots.used : 0
    return group ? Math.max(0, group.dailyLimit - used) : 0
  }

  // The duress PIN: forget the member, the boards and every copy
  async erase() {
    await this.close()
    fs.rmSync(this.dir, { recursive: true, force: true })
  }

  async close() {
    for (const drive of this.seeding.values()) await drive.close()
    this.stopCover()
    for (const board of this.boards.values()) await board.close()
    if (this.link) this.link.destroy()
    if (this.swarm) await this.swarm.destroy()
    await this.store.close()
  }
}

// How long the seeder should hold a report, in ms. A random delay means the
// posting time doesn't point at the moment the phone was in that place. It
// goes to the seeder in the upload offer and is never written into the post.
export function publishDelay(delay, now = Date.now()) {
  const minutes = (n) => Math.round(n * 60_000)
  if (delay === 'hours') return minutes(60 + Math.random() * 120)
  if (delay === 'tonight') {
    const midnight = new Date(now)
    midnight.setHours(24, 0, 0, 0)
    return midnight.getTime() - now + minutes(Math.random() * 90)
  }
  return 0
}
