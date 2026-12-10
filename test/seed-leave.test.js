import test from 'brittle'
import createTestnet from '@hyperswarm/testnet'
import b4a from 'b4a'
import crypto from 'hypercore-crypto'
import { Phone } from '../src/phone.js'

test('turning seeding off leaves other lookups on the same post running', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const phone = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap })
  t.teardown(() => phone.close())
  await phone.ready()

  const key = crypto.keyPair().publicKey
  const hex = b4a.toString(key, 'hex')
  const topic = crypto.discoveryKey(key)

  t.ok(await phone.seed(hex, true))
  const reading = phone.swarm.join(topic, { client: true, server: false }) // the post is open on screen
  await phone.swarm.flush()
  t.ok(phone.swarm.status(topic).isServer, 'announced while seeding')

  t.absent(await phone.seed(hex, false))
  const discovery = phone.swarm.status(topic)
  t.ok(discovery && !discovery.destroyed, 'the reader still looks for peers')
  t.absent(discovery.isServer, 'no longer announced')
  t.absent(reading.destroyed)
})
