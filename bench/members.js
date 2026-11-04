// Joins N members to a group and times it, then times the phone-side read
// of the group (what a phone does before every proof and on every launch).
//   node bench/members.js [N]
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Corestore from 'corestore'
import { Identity } from '@semaphore-protocol/identity'
import b4a from 'b4a'
import { Board } from '../src/board.js'
import { Editor, decodeInvite } from '../src/group.js'
import { readGroup } from '../src/members.js'

const N = Number(process.argv[2] || 2000)
const dir = await mkdtemp(join(tmpdir(), 'testigo-bench-'))
const store = new Corestore(dir)
const board = new Board(store.get({ name: 'board' }))
const editor = new Editor(board, { id: 'g', name: 'Bench' })
await editor.ready()

// Commitments made up front: identity generation isn't what's measured
const commitments = Array.from({ length: N }, () => String(new Identity().commitment))

let t = performance.now()
for (const commitment of commitments) await editor.join({ token: decodeInvite(editor.invite()).token, commitment })
const joinMs = performance.now() - t

t = performance.now()
const reads = 20
let group
for (let i = 0; i < reads; i++) group = await readGroup(board, commitments[N - 1])
const readMs = (performance.now() - t) / reads

console.log(JSON.stringify({
  members: N,
  joinTotalMs: Math.round(joinMs),
  joinPerMemberMs: +(joinMs / N).toFixed(2),
  boardBytes: board.bee.core.byteLength,
  readGroupMs: +readMs.toFixed(1),
  member: group.member,
  count: group.count
}))
await store.close()
await rm(dir, { recursive: true, force: true })
