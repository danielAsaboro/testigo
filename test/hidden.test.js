// A phone that only uses Tor: everything it does goes through the SOCKS port
// to the seeder's onion address, and it never creates a Hyperswarm or
// HyperDHT node. A fake SOCKS server stands in for Tor.

import test from 'brittle'
import net from 'node:net'
import dgram from 'node:dgram'
import b4a from 'b4a'
import { generateProof } from '@semaphore-protocol/proof'
import { Identity } from '@semaphore-protocol/identity'
import { Group } from '@semaphore-protocol/group'
import { TREE_DEPTH, artifactPaths, close as closeProofs } from '@testigo/authorship'
import { Seeder } from '../src/seeder.js'
import { Editor } from '../src/group.js'
import { Phone } from '../src/phone.js'
import { connectViaSocks } from '../src/tor.js'
import { decodeInvite } from '../src/join.js'
import { fakeSocks } from './helpers.js'

const ONION = 'testigoseederonionaddress.onion:80'

const prove = ({ member, commitments, message, scope }) =>
  generateProof(Identity.import(member), new Group(commitments.map(BigInt)), BigInt(message), BigInt(scope), TREE_DEPTH, artifactPaths())

// A seeder with no Hyperswarm at all: its only door is the onion port
async function node(t) {
  const seeder = new Seeder(await t.tmp(), { onion: ONION })
  const editor = new Editor(seeder.board, { id: 'g', name: 'Hidden group', onion: ONION })
  await seeder.ready()
  await editor.ready()
  seeder.on('peer', (stream) => editor.attach(stream))
  const { port } = await seeder.listen()
  const socks = await fakeSocks(t, port)
  t.teardown(() => seeder.close())
  return { seeder, editor, socks, tor: { socksPort: socks.port } }
}

const photo = { name: 'photo.jpg', type: 'image/jpeg', data: b4a.from('not really a jpeg') }

test('join, read, publish and verify with no Hyperswarm anywhere', async (t) => {
  const { seeder, editor, socks, tor } = await node(t)

  // Any UDP socket made from here on would be a DHT node
  const udp = []
  const createSocket = dgram.createSocket
  dgram.createSocket = (...args) => (udp.push(args), createSocket(...args))
  t.teardown(() => (dgram.createSocket = createSocket))

  const alice = new Phone(await t.tmp(), { prove, tor, minGroup: 0 })
  t.teardown(() => alice.close(), { order: -1 })
  await alice.ready()
  t.is(alice.swarm, null, 'no swarm')

  const invite = editor.invite()
  t.alike(decodeInvite(invite).onion, { host: 'testigoseederonionaddress.onion', port: 80 }, 'the invite carries the onion')
  const group = await alice.join(invite)
  t.ok(group.member, 'joined over the onion')
  t.is(alice.peers, 1)

  const stages = []
  const { key } = await alice.publish({ what: 'Roadblock', where: 'Puente 2', media: [photo] }, { onstage: (s) => stages.push(s) })
  t.alike(stages, ['clean', 'prove', 'connect', 'upload', 'wipe'])
  t.is((await seeder.board.list())[0].key, key)

  const bob = new Phone(await t.tmp(), { tor, minGroup: 0 })
  t.teardown(() => bob.close(), { order: -1 })
  await bob.ready()
  bob.state.onion = ONION
  await bob.follow(b4a.toString(seeder.board.key, 'hex'))
  t.is((await bob.feed())[0].what, 'Roadblock')
  const opened = await bob.open(key)
  t.alike(opened.checks.map((c) => c.ok), [true, true, true, true], 'signed, unchanged, witnessed, from the group')
  t.ok(await bob.seed(key, true), 'keeps a copy without announcing it')

  t.is(udp.length, 0, 'no UDP socket was ever opened')
  t.ok(socks.requested.length >= 3)
  t.ok(socks.requested.every((r) => r.atyp === 3 && r.host === 'testigoseederonionaddress.onion'), 'every connection asked Tor for the onion by name')
})

test('without Tor a report is refused, not sent some other way', async (t) => {
  const { editor, tor } = await node(t)
  const phone = new Phone(await t.tmp(), { prove, tor, minGroup: 0 })
  t.teardown(() => phone.close(), { order: -1 })
  await phone.join(editor.invite())

  // Same phone state, but as if the app had started with no Tor client
  phone.tor = null
  await t.exception(phone.publish({ what: 'x', media: [photo] }), /only sent over Tor/)
  t.is(phone.state.slots.used, 0, 'the slot was not spent')
})

test('a small group is refused unless the author insists', async (t) => {
  const { seeder, editor, tor } = await node(t)
  const phone = new Phone(await t.tmp(), { prove, tor })
  t.teardown(() => phone.close(), { order: -1 })
  await phone.join(editor.invite())

  const err = await phone.publish({ what: 'x', media: [photo] }).catch((e) => e)
  t.is(err.code, 'SMALL_GROUP')
  t.ok(/Only 1 person/.test(err.message))
  await phone.publish({ what: 'x', media: [photo], allowSmallGroup: true })
  t.is((await seeder.board.list()).length, 1)
})

test('a decoy looks like an upload and leaves nothing behind', async (t) => {
  const { seeder, editor, socks, tor } = await node(t)
  const phone = new Phone(await t.tmp(), { prove, tor, minGroup: 0 })
  t.teardown(() => phone.close(), { order: -1 })
  await phone.join(editor.invite())

  const before = socks.requested.length
  const cores = seeder.store.cores.size
  t.ok(await phone.cover(), 'the seeder took it')
  t.is(socks.requested.length, before + 1, 'one more connection to the onion, as for a report')
  t.is((await seeder.board.list()).length, 0, 'nothing listed')
  t.is(seeder.witness.length, 0, 'nothing witnessed')
  t.is(seeder.drives.size, 0, 'nothing kept')
  t.ok(seeder.store.cores.size <= cores + 2)
})

test('each upload logs in to Tor under its own name, reading under another', async (t) => {
  const logins = []
  const server = net.createServer((client) => {
    client.once('data', (hello) => {
      const wantsLogin = [...hello.subarray(2)].includes(2)
      client.write(Buffer.from([0x05, wantsLogin ? 0x02 : 0x00]))
      if (!wantsLogin) return logins.push(null)
      client.once('data', (auth) => {
        logins.push(auth.subarray(2, 2 + auth[1]).toString())
        client.write(Buffer.from([0x01, 0x00]))
        client.once('data', () => client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0])))
      })
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => new Promise((resolve) => server.close(resolve)))
  const socksPort = server.address().port

  for (const isolate of ['read', 'a1', 'b2']) (await connectViaSocks('x.onion', 80, { socksPort, isolate })).destroy()
  t.alike(logins, ['read', 'a1', 'b2'])
})

test('free the proof workers', async () => {
  await closeProofs()
})
