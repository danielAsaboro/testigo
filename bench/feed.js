// What it costs a phone to show a feed of N posts, each with 3 photos:
// opening every post in full (the old feed cards) versus fetching only
// each post's first photo.
//   node bench/feed.js [N]
import createTestnet from '@hyperswarm/testnet'
import Hyperswarm from 'hyperswarm'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import crypto from 'hypercore-crypto'
import b4a from 'b4a'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Seeder } from '../src/seeder.js'
import { Phone } from '../src/phone.js'
import { openChannel } from '../src/protocol.js'
import { Post } from '../src/post.js'

const N = Number(process.argv[2] || 10)
const PHOTO = 400 * 1024
const work = await mkdtemp(join(tmpdir(), 'testigo-feed-'))
const teardown = []
const testnet = await createTestnet(3, { teardown: (fn) => teardown.push(fn) })
const seeder = new Seeder(join(work, 'seeder'), { swarm: new Hyperswarm({ bootstrap: testnet.bootstrap }), acceptUnproven: true })
await seeder.ready()

for (let i = 0; i < N; i++) {
  const post = await Post.create(join(work, 'post' + i))
  for (let j = 0; j < 3; j++) await post.addMediaBuffer(`p${j}.jpg`, crypto.randomBytes(PHOTO), { type: 'image/jpeg' })
  await post.seal({ what: 'Post ' + i })
  const a = post.store.replicate(true)
  const b = seeder.store.replicate(false)
  a.pipe(b).pipe(a)
  seeder._attach(b)
  await new Promise((resolve) => openChannel(a, { onresult: resolve }).offer.send({ key: post.key }))
  a.destroy()
  b.destroy()
  await post.wipe()
}

async function run(label, fn) {
  const phone = new Phone(join(work, label), { bootstrap: testnet.bootstrap })
  await phone.follow(b4a.toString(seeder.board.key, 'hex'))
  await phone.swarm.flush()
  const feed = await phone.feed()
  const t = performance.now()
  let bytes = 0
  for (const entry of feed) bytes += await fn(phone, entry.key)
  const ms = performance.now() - t
  await phone.close()
  return { label, posts: feed.length, ms: Math.round(ms), mb: +(bytes / 1048576).toFixed(1) }
}

const full = await run('open-every-post', async (phone, key) => {
  const r = await phone.open(key)
  return r.media.reduce((n, m) => n + m.data.byteLength, 0)
})
const thumbs = await run('first-photo-only', async (phone, key) => (await phone.thumb(key)).data.byteLength)
console.log(JSON.stringify(full))
console.log(JSON.stringify(thumbs))

await seeder.swarm.destroy()
await seeder.close()
for (const fn of teardown) await fn()
await rm(work, { recursive: true, force: true })
