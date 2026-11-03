#!/usr/bin/env node
// Publishes one post from this machine and keeps seeding it on the public
// Hyperswarm network, so another device (the iPad reader) can open it.
//
//   node bin/demo.js [photo.jpg]
//
// The uploader reaches the seeder over localhost TCP here, because both run
// on this Mac and Tor isn't installed. Set TESTIGO_SOCKS=127.0.0.1:9050 and
// TESTIGO_ONION=<seeder>.onion to go through Tor instead.

import { mkdtemp, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import net from 'node:net'
import Hyperswarm from 'hyperswarm'
import { createMember, createGroup, prove, close } from '@testigo/authorship'
import { Post } from '../src/post.js'
import { Seeder } from '../src/seeder.js'
import { uploadPost } from '../src/uploader.js'
import { connectViaSocks } from '../src/tor.js'
import { cleanImage } from '../src/media.js'

const work = await mkdtemp(join(tmpdir(), 'testigo-demo-'))
const member = createMember()
const group = createGroup([member.commitment])

const swarm = new Hyperswarm()
const seeder = new Seeder(join(work, 'seeder'), { roots: [group.root], swarm })
const { port } = await seeder.listen()

// Clean the photo, or make a test image if none was given.
const input = process.argv[2] || join(work, 'sample.jpg')
if (!process.argv[2]) {
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1600x1200', '-frames:v', '1', input])
}
const cleaned = await cleanImage(input, join(work, 'clean.jpg'))

const post = await Post.create(join(work, 'post'))
await post.addMedia('photo.jpg', createReadStream(cleaned), { type: 'image/jpeg' })
const { key, contentHash } = await post.seal({
  what: 'Checkpoint on the highway north of town',
  where: 'Highway 85, km 42',
  when: new Date().toISOString().slice(0, 16).replace('T', ' ')
})
await post.sign(await prove({ member, group, groupId: 'demo', postKey: key, contentHash }))
await close()

const connect = process.env.TESTIGO_SOCKS
  ? () => {
      const [socksHost, socksPort] = process.env.TESTIGO_SOCKS.split(':')
      return connectViaSocks(process.env.TESTIGO_ONION, 7000, { socksHost, socksPort: Number(socksPort) })
    }
  : () => new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => resolve(socket))
      socket.once('error', reject)
    })

const res = await uploadPost(post, { connect })
if (!res.stored) throw new Error('Seeder refused the post: ' + res.reason)
await post.wipe()

await swarm.flush()
const hex = key.toString('hex')
spawnSync('pbcopy', { input: hex })
console.log('Seeding post', hex)
console.log('Copied to the clipboard. Paste it into the reader. Ctrl+C to stop.')

process.once('SIGINT', async () => {
  await swarm.destroy()
  await seeder.close()
  await rm(work, { recursive: true, force: true })
  process.exit(0)
})
