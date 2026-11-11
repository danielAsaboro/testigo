// What an observer can learn about when, and how much, an author uploaded.

import test from 'brittle'
import b4a from 'b4a'
import { close as closeProofs } from '@testigo/authorship'
import { Seeder } from '../src/seeder.js'
import { uploadPost } from '../src/uploader.js'
import { bucket, PAD_FILE, POST_FILE } from '../src/post.js'
import { RECEIPT } from '../src/witness.js'
import { makeGroup, makePost, tcp } from './helpers.js'


test('size buckets: few of them, never more than half again as much', (t) => {
  const seen = new Set()
  for (let size = 1; size < 512 * 1024 * 1024; size = Math.ceil(size * 1.07)) {
    const b = bucket(size)
    seen.add(b)
    t.absent(b < size || (size > 64 * 1024 && b > size * 1.5), 'bucket fits ' + size)
    if (b < size || (size > 64 * 1024 && b > size * 1.5)) return
  }
  t.ok(seen.size < 40, seen.size + ' buckets up to 512 MB')
})

test('the drive is padded to a bucket and two different posts weigh the same', async (t) => {
  const { members, group } = makeGroup()
  const a = await makePost(t, { member: members[0], group, size: 70_000 })
  const b = await makePost(t, { member: members[1], group, size: 90_000 })
  t.teardown(() => Promise.all([a.wipe(), b.wipe()]))

  const weigh = async (post) => {
    let n = 0
    for await (const e of post.drive.list('/')) if (e.key !== '/authorship.json') n += e.value.blob.byteLength
    return n
  }
  t.is(await weigh(a), 96 * 1024)
  t.is(await weigh(b), 96 * 1024)
  t.ok(await a.drive.exists(PAD_FILE))
})

test('the delay is not in the post, and nothing public moves before the tick', async (t) => {
  const { members, group } = makeGroup()
  const seeder = new Seeder(await t.tmp(), { roots: [group.root], tick: 1500, jitter: 200 })
  t.teardown(() => seeder.close())
  const { port } = await seeder.listen()
  await seeder.ready()

  const post = await makePost(t, { member: members[0], group })
  const json = b4a.toString(await post.drive.get(POST_FILE))
  t.absent(/publishAfter|delay|"at"/.test(json), 'post.json carries no time of sending')

  const published = new Promise((resolve) => seeder.once('published', resolve))
  const sent = Date.now()
  t.ok((await uploadPost(post, { connect: tcp(port), delay: 300 })).stored)
  await post.wipe()

  t.is((await seeder.board.list()).length, 0, 'board unchanged at upload time')
  t.is(seeder.witness.length, 0, 'receipt log unchanged at upload time')

  await published
  const [entry] = await seeder.board.list()
  t.is(entry.storedAt % 1500, 0, 'listed with the tick as its time')
  t.ok(entry.storedAt >= sent + 300, 'after the delay asked for')
  const receipt = await seeder.witness.session({ valueEncoding: RECEIPT }).get(entry.witness)
  t.is(receipt.storedAt, entry.storedAt, 'the receipt carries the same tick')
})

test('free the proof workers', async () => {
  await closeProofs()
})
