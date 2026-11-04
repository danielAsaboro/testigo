import test from 'brittle'
import createTestnet from '@hyperswarm/testnet'
import Hyperswarm from 'hyperswarm'
import b4a from 'b4a'
import { generateProof } from '@semaphore-protocol/proof'
import { Identity } from '@semaphore-protocol/identity'
import { Group } from '@semaphore-protocol/group'
import { TREE_DEPTH, artifactPaths, close as closeProofs } from '@testigo/authorship'
import { Seeder } from '../src/seeder.js'
import { Editor } from '../src/group.js'
import { Phone } from '../src/phone.js'

// What the iPad's hidden WebView does
const prove = ({ member, commitments, message, scope }) =>
  generateProof(Identity.import(member), new Group(commitments.map(BigInt)), BigInt(message), BigInt(scope), TREE_DEPTH, artifactPaths())

async function node(t, testnet) {
  const seeder = new Seeder(await t.tmp(), { swarm: new Hyperswarm({ bootstrap: testnet.bootstrap }) })
  const editor = new Editor(seeder.board, { id: 'g', name: 'Test group' })
  await seeder.ready()
  await editor.ready()
  editor.onchange = (roots) => seeder.setRoots(roots)
  seeder.on('peer', (stream) => editor.attach(stream))
  t.teardown(async () => {
    await seeder.swarm.destroy()
    await seeder.close()
  })
  return { seeder, editor }
}

test('join with an invite, publish with a proof, a second phone reads, verifies and seeds it', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { seeder, editor } = await node(t, testnet)

  const alice = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap, prove })
  t.teardown(() => alice.close())
  await alice.ready()

  const group = await alice.join(editor.invite())
  t.is(group.name, 'Test group')
  t.ok(group.member, 'the editors added this phone')
  t.is(editor.commitments.length, 1)

  const stages = []
  const { key } = await alice.publish(
    { what: 'Roadblock at the bridge', where: 'Puente 2', region: 'Tamaulipas', when: 'Now', media: [{ name: 'photo.jpg', type: 'image/jpeg', data: b4a.from('not really a jpeg') }] },
    { onstage: (s) => stages.push(s) }
  )
  t.alike(stages, ['clean', 'prove', 'connect', 'upload', 'wipe'])
  t.is((await seeder.board.list())[0].key, key)

  const bob = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap })
  t.teardown(() => bob.close())
  await bob.ready()
  await bob.follow(b4a.toString(seeder.board.key, 'hex'))
  await bob.swarm.flush()

  const feed = await bob.feed()
  t.is(feed[0].what, 'Roadblock at the bridge')

  const opened = await bob.open(key)
  t.alike(opened.checks.map((c) => c.ok), [true, true, true, true], 'signed, unchanged, witnessed, from the group')
  t.is(b4a.toString(opened.media[0].data), 'not really a jpeg')

  t.ok(await bob.seed(key, true), 'keeps a copy')
})

test('a delayed report is stored now and listed on the board only when due', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { seeder, editor } = await node(t, testnet)
  const phone = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap, prove })
  t.teardown(() => phone.close())
  await phone.join(editor.invite())

  // Stand in for a 1 to 3 hour delay with a short one
  const draft = { what: 'Later', media: [{ name: 'a.jpg', type: 'image/jpeg', data: b4a.from('x') }], delay: 'soon' }
  const published = new Promise((resolve) => seeder.once('published', resolve))
  const post = await import('../src/post.js')
  const seal = post.Post.prototype.seal
  post.Post.prototype.seal = function (d) {
    return seal.call(this, { ...d, publishAfter: Date.now() + 1500 })
  }
  t.teardown(() => {
    post.Post.prototype.seal = seal
  })

  const { key } = await phone.publish(draft)
  t.is((await seeder.board.list()).length, 0, 'not on the board yet')
  await published
  t.is((await seeder.board.list())[0].key, key, 'listed once due')
  t.is(await phone.slotsLeft(), 2)
})

test('a phone that follows the board can still join after the editors restart', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const dir = await t.tmp()
  const first = new Seeder(dir, { swarm: new Hyperswarm({ bootstrap: testnet.bootstrap }) })
  const firstEditor = new Editor(first.board, { id: 'g', name: 'Test group' })
  await first.ready()
  await firstEditor.ready()
  first.on('peer', (stream) => firstEditor.attach(stream))

  const phone = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap })
  t.teardown(() => phone.close())
  await phone.follow(b4a.toString(first.board.key, 'hex'))
  await phone.swarm.flush()

  await first.swarm.destroy()
  await first.close()

  // Same storage, new keypair on the network
  const second = new Seeder(dir, { swarm: new Hyperswarm({ bootstrap: testnet.bootstrap }) })
  const editor = new Editor(second.board, { id: 'g', name: 'Test group' })
  await second.ready()
  await editor.ready()
  second.on('peer', (stream) => editor.attach(stream))
  t.teardown(async () => {
    await second.swarm.destroy()
    await second.close()
  })

  const group = await phone.join(editor.invite(), { timeout: 20_000 })
  t.ok(group.member)
})

test('a phone already connected to the board joins over that connection', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { seeder, editor } = await node(t, testnet)
  const phone = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap })
  t.teardown(() => phone.close())
  await phone.follow(b4a.toString(seeder.board.key, 'hex'))
  await phone.swarm.flush()
  t.ok(phone.swarm.connections.size > 0, 'connected before joining')
  const group = await phone.join(editor.invite(), { timeout: 10_000 })
  t.ok(group.member)
})

test('a spent invite is refused', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { editor } = await node(t, testnet)
  const code = editor.invite()

  const a = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap })
  const b = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap })
  t.teardown(() => a.close())
  t.teardown(() => b.close())
  await a.join(code)
  await t.exception(b.join(code), /not valid/)
})

test('teardown', async () => {
  await closeProofs()
})
