import test from 'brittle'
import createTestnet from '@hyperswarm/testnet'
import Hyperswarm from 'hyperswarm'
import { close as closeProofs } from '@testigo/authorship'
import { Seeder } from '../src/seeder.js'
import { Reader } from '../src/reader.js'
import { uploadPost } from '../src/uploader.js'
import { connectViaSocks } from '../src/tor.js'
import { verifyMedia } from '../src/verify.js'
import { makeGroup, makePost, tcp, fakeSocks } from './helpers.js'

test('upload over a plain stream, wipe the author, read from the seeder', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { members, group } = makeGroup()

  const seeder = new Seeder(await t.tmp(), {
    roots: [group.root],
    swarm: new Hyperswarm({ bootstrap: testnet.bootstrap })
  })
  t.teardown(async () => {
    await seeder.swarm.destroy()
    await seeder.close()
  })
  const { port } = await seeder.listen()

  const post = await makePost(t, { member: members[0], group, size: 1024 * 1024 })
  const key = post.key

  const res = await uploadPost(post, { connect: tcp(port) })
  t.alike(res, { stored: true, reason: null }, 'seeder stored the post')

  // The author's copy, and with it the throwaway secret key, is gone.
  await post.wipe()

  const reader = new Reader(await t.tmp(), { roots: [group.root], bootstrap: testnet.bootstrap })
  t.teardown(() => reader.close())

  const opened = await reader.open(key)
  t.ok(opened.ok, 'post verifies: ' + opened.reason)
  t.is(opened.post.what, 'Checkpoint on the highway')
  t.ok((await verifyMedia(opened.drive, opened.post)).ok, 'media matches the hashes the proof covers')
})

test('upload through a SOCKS5 proxy sends the onion name, not an IP', async (t) => {
  const { members, group } = makeGroup()

  const seeder = new Seeder(await t.tmp(), { roots: [group.root] })
  t.teardown(() => seeder.close())
  const { port } = await seeder.listen()

  const socks = await fakeSocks(t, port)
  const onion = 'testigoseederexampleexampleexampleexampleexampleexample.onion'

  const post = await makePost(t, { member: members[1], group })
  t.teardown(() => post.wipe())

  const res = await uploadPost(post, {
    connect: () => connectViaSocks(onion, 7000, { socksPort: socks.port })
  })

  t.ok(res.stored)
  t.alike(socks.requested, [{ atyp: 3, host: onion, port: 7000 }], 'hostname went to the proxy unresolved')
})

test('a seeder rejects a post with no proof before downloading its media', async (t) => {
  const { members, group } = makeGroup()

  const seeder = new Seeder(await t.tmp(), { roots: [group.root], fetchTimeout: 2000 })
  t.teardown(() => seeder.close())
  const { port } = await seeder.listen()

  const post = await makePost(t, { member: members[0], group, sign: false, size: 4 * 1024 * 1024 })
  t.teardown(() => post.wipe())
  await post.sign({ version: 1, groupId: 'test-group', date: '2026-11-03', slot: 0, proof: null })

  // post.json and authorship.json live in the blobs core too, after the media.
  const { blob } = (await post.drive.entry('/media/clip.bin')).value
  const blobs = await post.drive.getBlobs()
  let mediaBlocks = 0
  blobs.core.on('upload', (index) => {
    if (index >= blob.blockOffset && index < blob.blockOffset + blob.blockLength) mediaBlocks++
  })

  const res = await uploadPost(post, { connect: tcp(port) })
  t.is(res.stored, false)
  t.is(res.reason, 'missing proof')
  t.is(mediaBlocks, 0, 'no media block left the device')
})

test('a seeder rejects posts from a removed member', async (t) => {
  const { members, group } = makeGroup()
  const captured = members[2]

  const seeder = new Seeder(await t.tmp(), { roots: [group.root] })
  t.teardown(() => seeder.close())
  const { port } = await seeder.listen()

  // The captor still holds the identity and the old group.
  const post = await makePost(t, { member: captured, group })
  t.teardown(() => post.wipe())

  // Editors remove the member and publish a new root before the upload lands.
  const updated = makeGroupWithout(group, captured)
  seeder.setRoots([updated.root])

  const res = await uploadPost(post, { connect: tcp(port) })
  t.is(res.stored, false)
  t.is(res.reason, 'unknown or retired group root')
})

test('teardown', async () => {
  await closeProofs()
})

function makeGroupWithout(group, member) {
  const copy = group.constructor.import(group.export())
  copy.removeMember(copy.indexOf(member.commitment))
  return copy
}
