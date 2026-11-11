#!/usr/bin/env node
// A group's node: its editors and one seeder, on one machine, on the public
// Hyperswarm network. Phones follow its board, join with its invites and
// send reports to it.
//
//   node bin/node.js                 start, print the board key and an invite
//   node bin/node.js --demo          also publish a few demo posts from a demo member
//   node bin/node.js --dev           list reports at once, not in held batches
//   node bin/node.js --onion host.onion:80   this node's onion address (or TESTIGO_ONION).
//                                    Point the onion service at --upload-port (default 7357).
//                                    Phones that only use Tor read, join and send through it.
//   kill -USR2 <pid>                 print one more invite (the node keeps running)
//
// State lives in .testigo/node (gitignored). Delete it for a fresh group.

import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { createReadStream, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Hyperswarm from 'hyperswarm'
import b4a from 'b4a'
import { createMember, createGroup, prove, close } from '@testigo/authorship'
import { Seeder } from '../src/seeder.js'
import { Editor } from '../src/group.js'
import { Post } from '../src/post.js'
import { cleanImage } from '../src/media.js'
import { openChannel } from '../src/protocol.js'

const ROOT = fileURLToPath(new URL('../.testigo/node', import.meta.url))
const GROUP = { id: 'frontera-norte', name: 'Frontera Norte', dailyLimit: 3, editors: 5 }

// A peer's bad message must not take the node down; log it and keep serving
process.on('uncaughtException', (err) => console.error('Error', err))
process.on('unhandledRejection', (err) => console.error('Error', err))

await mkdir(ROOT, { recursive: true })
const swarm = new Hyperswarm()
// Posts are listed in batches every five minutes after a random hold of up to
// ten, so the time a post appears says little about when it was sent. --dev
// lists at once, for working on the app.
const dev = process.argv.includes('--dev')
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null)
const onion = arg('--onion') || process.env.TESTIGO_ONION || null
const seeder = new Seeder(join(ROOT, 'seeder'), { swarm, tick: dev ? 0 : 5 * 60_000, jitter: dev ? 0 : 10 * 60_000, onion })
const editor = new Editor(seeder.board, { ...GROUP, onion })

await seeder.ready()
await editor.ready()
if (onion) {
  // Localhost only: Tor's HiddenServicePort forwards the onion here
  const { port } = await seeder.listen(Number(arg('--upload-port')) || 7357)
  console.log('Onion  ', onion, '-> 127.0.0.1:' + port)
}
editor.onchange = () => {
  console.log('Group now has', editor.count, 'members')
}
seeder.on('peer', (stream) => editor.attach(stream))
seeder.on('stored', ({ key }) => console.log('Stored', b4a.toString(key, 'hex')))
seeder.on('rejected', ({ key, reason }) => console.log('Rejected', b4a.toString(key, 'hex'), reason))

// Invites live in memory: restarting the node voids the unused ones
const invitesFile = join(ROOT, 'invite.txt')
const code = editor.invite()
await writeFile(invitesFile, code + '\n')

console.log('Board  ', b4a.toString(seeder.board.key, 'hex'))
console.log('Invite ', code)
console.log('Link    testigo://onboarding/join?code=' + code)
spawnSync('pbcopy', { input: 'testigo://onboarding/join?code=' + code })
console.log('(link copied to the clipboard)')

if (process.argv.includes('--demo')) await publishDemo()

await swarm.flush()
console.log('Serving. Ctrl+C to stop.')

// kill -USR2 <pid> prints one more invite without restarting
process.on('SIGUSR2', () => console.log('Invite ', editor.invite()))

process.once('SIGINT', async () => {
  await swarm.destroy()
  await seeder.close()
  await close()
  process.exit(0)
})

// A demo member, kept in .testigo/node/demo-member.txt, posts real photos
// through the same checks as anyone: a proof against the published root, an
// upload, the board entry.
async function publishDemo() {
  const memberFile = join(ROOT, 'demo-member.txt')
  const member = existsSync(memberFile) ? createMember((await readFile(memberFile, 'utf8')).trim()) : createMember()
  await writeFile(memberFile, member.export())
  if (!editor.commitments.includes(String(member.commitment))) await editor.add(member.commitment)

  const work = await mkdtemp(join(tmpdir(), 'testigo-demo-'))
  const reports = [
    { what: 'Armed checkpoint on Highway 85, northbound', where: 'Nuevo Laredo, km 42', when: 'Tonight, about 22:40', photo: 'photo-1763328002512-6ca1315775e1', tags: ['checkpoint'] },
    { what: 'Burned vehicles blocking the Monterrey road', where: 'Ciudad Victoria, south exit', when: 'This evening, 19:10', photo: 'photo-1631694991074-a89d8814454b', tags: ['blockade'] },
    { what: 'Families gather outside the state prosecutor’s office', where: 'Ciudad Victoria, centro', when: 'This morning', photo: 'photo-1591588211599-04eeffe9acc7', tags: ['protest'] }
  ]

  const existing = await seeder.board.list()
  for (const [slot, r] of reports.entries()) {
    if (existing.some((e) => e.what === r.what)) continue
    const raw = join(work, r.photo + '.jpg')
    spawnSync('curl', ['-sL', '-o', raw, `https://images.unsplash.com/${r.photo}?w=1600&q=80&auto=format&fit=crop&fm=jpg`])
    const cleaned = await cleanImage(raw, join(work, r.photo + '-clean.jpg'))

    const post = await Post.create(join(work, 'post-' + slot))
    await post.addMedia('photo.jpg', createReadStream(cleaned), { type: 'image/jpeg' })
    const { key, contentHash } = await post.seal({ what: r.what, where: r.where, region: 'Tamaulipas', when: r.when, tags: r.tags })
    const group = createGroup(editor.commitments)
    await post.sign(await prove({ member, group, groupId: GROUP.id, postKey: key, contentHash, slot }))

    const res = await offerLocally(post)
    console.log(res.stored ? 'Demo post stored' : 'Demo post refused: ' + res.reason, r.what)
    await post.wipe()
  }
  await rm(work, { recursive: true, force: true })
}

// Hands a post to this node's own seeder over an in-memory replication pair
async function offerLocally(post) {
  const a = post.store.replicate(true)
  const b = seeder.store.replicate(false)
  a.pipe(b).pipe(a)
  seeder._attach(b)
  try {
    return await new Promise((resolve) => {
      const channel = openChannel(a, { onresult: resolve })
      channel.offer.send({ key: post.key })
    })
  } finally {
    a.destroy()
    b.destroy()
  }
}
