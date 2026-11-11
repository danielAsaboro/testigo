import test from 'brittle'
import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import createTestnet from '@hyperswarm/testnet'
import Hyperswarm from 'hyperswarm'
import b4a from 'b4a'
import { RECEIPT, witness, checkReceipt } from '../src/witness.js'
import { Seeder } from '../src/seeder.js'
import { Editor } from '../src/group.js'
import { Phone } from '../src/phone.js'

test('a receipt matches the stored version and catches a later append', async (t) => {
  const store = new Corestore(await t.tmp())
  t.teardown(() => store.close())
  const drive = new Hyperdrive(store.namespace('post'))
  const log = store.get({ name: 'witness', valueEncoding: RECEIPT })
  await drive.put('/post.json', b4a.from('{"what":"x"}'))
  await drive.put('/media/a.jpg', b4a.from('pixels'))

  const seq = await witness(log, drive, 1234)
  const ok = await checkReceipt(log, seq, drive)
  t.is(ok.ok, true)
  t.is(ok.storedAt, 1234)

  // Someone with the post key adds a file after the seeder stored it
  await drive.put('/media/b.jpg', b4a.from('swapped'))
  const later = await checkReceipt(log, seq, drive)
  t.is(later.ok, false)
  t.is(later.reason, 'Changed since the seeder stored it')
})

test('the HyperDHT firewall turns uploads away while the seeder is busy', async (t) => {
  const testnet = await createTestnet(3, t.teardown)
  const seeder = new Seeder(await t.tmp(), { swarm: new Hyperswarm({ bootstrap: testnet.bootstrap }), maxUploads: 0 })
  const editor = new Editor(seeder.board, { id: 'g', name: 'Busy group' })
  await seeder.ready()
  await editor.ready()
  seeder.on('peer', (stream) => editor.attach(stream))
  t.teardown(async () => {
    await seeder.swarm.destroy()
    await seeder.close()
  })

  const phone = new Phone(await t.tmp(), { bootstrap: testnet.bootstrap, prove: async () => ({}), allowDirect: true, minGroup: 0 })
  t.teardown(() => phone.close())
  await phone.join(editor.invite())

  const draft = { what: 'Refused', media: [{ name: 'a.jpg', type: 'image/jpeg', data: b4a.from('x') }] }
  await t.exception(phone.publish(draft, { timeout: 15_000 }), /busy or offline/)
  t.is((await seeder.board.list()).length, 0)
})
