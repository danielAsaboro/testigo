// A group's editors, and how a member joins.
//
// Editors meet a person, then hand them a one-time invite. The invite names
// the editors' board and carries a random token. The member's phone makes a
// Semaphore identity, connects to the board over Hyperswarm and sends the
// token with its commitment. The editor checks the token, adds the
// commitment and republishes the group on the board. Editors learn that
// someone joined, never who: the invite is the only link, and it is spent.
//
// The board entry 'group/<id>' is everything a member needs to prove and
// everyone else needs to check: the commitments (Semaphore groups are
// public), and every root that is still valid. Adding a member keeps the old
// roots, so proofs made a moment earlier still pass. Removing one retires
// them all.

import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { createGroup } from '@testigo/authorship'
import { encodeInvite, openJoinChannel } from './join.js'
import { WIDTH, commitmentBytes, indexOf, memberKey, readGroup, rootKey, toList } from './members.js'

export { JOIN_PROTOCOL, encodeInvite, decodeInvite, openJoinChannel } from './join.js'

const INVITE_TTL = 7 * 24 * 60 * 60_000

export class Editor {
  // board: the Board this editor writes the group to (the seeder's own)
  // onion: the seeder's onion address as 'host:port', put into every invite
  constructor(board, { id, name, dailyLimit = 3, editors = 1, onion = null } = {}) {
    this.board = board
    this.onion = onion
    this.id = id
    this.name = name
    this.dailyLimit = dailyLimit
    this.editors = editors
    // Members as one flat buffer of 32-byte commitments, grown by doubling,
    // and the Semaphore tree kept alongside so a join hashes one path
    // (log n) instead of rebuilding the whole tree
    this.flat = new Uint8Array(64 * WIDTH)
    this.count = 0
    this.group = createGroup()
    this.epoch = 0
    this.invites = new Map()
    this.onchange = null
  }

  async ready() {
    await this.board.ready()
    const node = await this.board.bee.get('group/' + this.id)
    if (!node) return this._publish(true, null)
    this.epoch = node.value.epoch || 0
    // Boards from before this layout kept every commitment and root in the header
    if (Array.isArray(node.value.commitments)) {
      for (const c of node.value.commitments) this._push(c)
      const batch = this.board.bee.batch()
      for (let i = 0; i < this.count; i++) await batch.put(memberKey(this.id, i), this._hex(i))
      for (const r of node.value.roots || []) await batch.put(rootKey(this.id, r), { epoch: this.epoch })
      await batch.flush()
      return this._publish(true, null)
    }
    const g = await readGroup(this.board)
    for (let i = 0; i < g.count; i++) this._push(BigInt('0x' + b4a.toString(g.flat.subarray(i * WIDTH, (i + 1) * WIDTH), 'hex')))
  }

  get root() {
    return this.count ? String(this.group.root) : null
  }

  get commitments() {
    return toList(this.flat, this.count)
  }

  _push(commitment) {
    if ((this.count + 1) * WIDTH > this.flat.byteLength) {
      const grown = new Uint8Array(this.flat.byteLength * 2)
      grown.set(this.flat)
      this.flat = grown
    }
    this.flat.set(commitmentBytes(commitment), this.count * WIDTH)
    this.group.addMember(BigInt(commitment))
    return this.count++
  }

  _hex(i) {
    return b4a.toString(this.flat.subarray(i * WIDTH, (i + 1) * WIDTH), 'hex')
  }

  invite({ ttl = INVITE_TTL } = {}) {
    const token = crypto.randomBytes(16)
    this.invites.set(b4a.toString(token, 'hex'), Date.now() + ttl)
    return encodeInvite(this.board.key, token, this.onion)
  }

  // Wire this to every connection on the board's topic
  attach(stream) {
    const channel = openJoinChannel(stream, {
      onrequest: (req) => {
        this.join(req).then((res) => channel.answer.send(res))
      }
    })
  }

  async join({ token, commitment }) {
    const id = b4a.toString(token, 'hex')
    const expires = this.invites.get(id)
    if (!expires) return { ok: false, reason: 'This invite is not valid' }
    if (expires < Date.now()) {
      this.invites.delete(id)
      return { ok: false, reason: 'This invite has expired' }
    }
    if (!/^\d{1,78}$/.test(commitment)) return { ok: false, reason: 'Bad commitment' }
    this.invites.delete(id)
    if (indexOf(this.flat, this.count, commitmentBytes(commitment)) === -1) await this.add(commitment)
    return { ok: true, reason: null }
  }

  async add(commitment) {
    const index = this._push(commitment)
    await this._publish(true, index)
  }

  // Semaphore keeps the tree's shape: a removed member's leaf becomes zero
  async remove(commitment) {
    const index = indexOf(this.flat, this.count, commitmentBytes(commitment))
    if (index === -1) return
    this.flat.fill(0, index * WIDTH, (index + 1) * WIDTH)
    this.group.removeMember(index)
    await this._publish(false, index)
  }

  // Writes the changed member, the new root and the small header in one
  // batch: a constant amount per change, whatever the group's size
  async _publish(keepRoots, index) {
    if (!keepRoots) this.epoch++
    const root = this.root
    const batch = this.board.bee.batch()
    if (index !== null) await batch.put(memberKey(this.id, index), this._hex(index))
    if (root) await batch.put(rootKey(this.id, root), { epoch: this.epoch })
    await batch.put('group/' + this.id, {
      id: this.id,
      name: this.name,
      dailyLimit: this.dailyLimit,
      editors: this.editors,
      count: this.count,
      epoch: this.epoch,
      root,
      updatedAt: Date.now()
    })
    await batch.flush()
    if (this.onchange) this.onchange(root)
  }
}
