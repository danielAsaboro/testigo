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

export { JOIN_PROTOCOL, encodeInvite, decodeInvite, openJoinChannel } from './join.js'

const INVITE_TTL = 7 * 24 * 60 * 60_000

export class Editor {
  // board: the Board this editor writes the group to (the seeder's own)
  constructor(board, { id, name, dailyLimit = 3, editors = 1 } = {}) {
    this.board = board
    this.id = id
    this.name = name
    this.dailyLimit = dailyLimit
    this.editors = editors
    this.commitments = []
    this.roots = []
    this.invites = new Map()
    this.onchange = null
  }

  async ready() {
    await this.board.ready()
    const node = await this.board.bee.get('group/' + this.id)
    if (node) {
      this.commitments = node.value.commitments
      this.roots = node.value.roots
    } else {
      await this._publish(true)
    }
  }

  get root() {
    return this.roots[this.roots.length - 1] || null
  }

  invite({ ttl = INVITE_TTL } = {}) {
    const token = crypto.randomBytes(16)
    this.invites.set(b4a.toString(token, 'hex'), Date.now() + ttl)
    return encodeInvite(this.board.key, token)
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
    if (!this.commitments.includes(commitment)) {
      this.commitments.push(commitment)
      await this._publish(true)
    }
    return { ok: true, reason: null }
  }

  async add(commitment) {
    this.commitments.push(String(commitment))
    await this._publish(true)
  }

  async remove(commitment) {
    this.commitments = this.commitments.filter((x) => x !== String(commitment))
    await this._publish(false)
  }

  async _publish(keepRoots) {
    const root = this.commitments.length ? String(createGroup(this.commitments).root) : null
    this.roots = keepRoots ? [...this.roots, root].filter(Boolean) : [root].filter(Boolean)
    this.roots = [...new Set(this.roots)]
    await this.board.bee.put('group/' + this.id, {
      id: this.id,
      name: this.name,
      dailyLimit: this.dailyLimit,
      editors: this.editors,
      commitments: this.commitments,
      roots: this.roots,
      updatedAt: Date.now()
    })
    if (this.onchange) this.onchange(this.roots)
  }
}
