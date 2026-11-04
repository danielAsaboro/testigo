import test from 'brittle'
import createTestnet from '@hyperswarm/testnet'
import Hyperswarm from 'hyperswarm'
import Corestore from 'corestore'
import b4a from 'b4a'
import { close as closeProofs } from '@testigo/authorship'
import { Seeder } from '../src/seeder.js'
import { Board } from '../src/board.js'
import { uploadPost } from '../src/uploader.js'
import { makeGroup, makePost, tcp } from './helpers.js'

test('a stored post shows up on the seeder board, readable by key over the swarm', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { members, group } = makeGroup()

  const seeder = new Seeder(await t.tmp(), { roots: [group.root], swarm: new Hyperswarm({ bootstrap: testnet.bootstrap }) })
  t.teardown(async () => {
    await seeder.swarm.destroy()
    await seeder.close()
  })
  await seeder.ready()
  const { port } = await seeder.listen()

  const post = await makePost(t, { member: members[0], group })
  const key = post.key
  t.ok((await uploadPost(post, { connect: tcp(port) })).stored)
  await post.wipe()

  const local = await seeder.board.list()
  t.is(local.length, 1)
  t.is(local[0].key, b4a.toString(key, 'hex'))
  t.is(local[0].proof, true)

  // A reader follows the board by its key alone
  const store = new Corestore(await t.tmp())
  const swarm = new Hyperswarm({ bootstrap: testnet.bootstrap })
  t.teardown(async () => {
    await swarm.destroy()
    await store.close()
  })
  swarm.on('connection', (conn) => store.replicate(conn))
  const board = new Board(store.get({ key: seeder.board.key }))
  await board.ready()
  swarm.join(board.discoveryKey, { server: false, client: true })
  await swarm.flush()
  await board.bee.core.update({ wait: true })

  const remote = await board.list()
  t.is(remote.length, 1)
  t.is(remote[0].what, 'Checkpoint on the highway')
})

test('a development seeder takes an unproven post offered straight over the swarm', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const { members, group } = makeGroup()

  const seeder = new Seeder(await t.tmp(), {
    roots: [group.root],
    acceptUnproven: true,
    swarm: new Hyperswarm({ bootstrap: testnet.bootstrap })
  })
  t.teardown(async () => {
    await seeder.swarm.destroy()
    await seeder.close()
  })
  await seeder.ready()

  const post = await makePost(t, { member: members[0], group, sign: false })
  t.teardown(() => post.wipe())

  // The uploader insists on a proof, so offer by hand, the way the iPad does
  const { openChannel } = await import('../src/protocol.js')
  const swarm = new Hyperswarm({ bootstrap: testnet.bootstrap })
  t.teardown(() => swarm.destroy())

  const res = await new Promise((resolve) => {
    swarm.on('connection', (conn) => {
      const stream = post.store.replicate(conn)
      const channel = openChannel(stream, { onresult: resolve })
      channel.offer.send({ key: post.key })
    })
    swarm.join(seeder.board.discoveryKey, { server: false, client: true })
  })

  t.alike(res, { stored: true, reason: null })
  const [entry] = await seeder.board.list()
  t.is(entry.proof, false, 'flagged as unproven')
})

test('teardown', async () => {
  await closeProofs()
})
