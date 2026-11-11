// What someone holding the phone's files can learn, and what the PINs do.

import test from 'brittle'
import fs from 'node:fs'
import crypto from 'hypercore-crypto'
import { Phone } from '../src/phone.js'
import { Vault } from '../src/vault.js'

const cheap = { ops: 1, mem: 8 * 1024 * 1024 }
const SECRET = 'member-secret-0123456789'
const BOARD = 'ab'.repeat(32)

test('nothing about the owner is readable in the saved file', async (t) => {
  const dir = await t.tmp()
  const vault = new Vault(dir + '/vault', { deviceKey: crypto.randomBytes(32), cost: cheap })
  const state = { member: SECRET, boards: [BOARD], slots: { date: '2026-11-11', used: 2 } }

  vault.save(state)
  let file = fs.readFileSync(dir + '/vault', 'utf8')
  t.absent(file.includes(SECRET) || file.includes(BOARD) || file.includes('2026-11-11'), 'sealed even before PINs are set')

  vault.setPins({ unlock: '123456', duress: '654321' }, state)
  file = fs.readFileSync(dir + '/vault', 'utf8')
  t.absent(file.includes(SECRET) || file.includes(BOARD) || file.includes('123456'), 'sealed under the PINs')

  const { slots } = JSON.parse(file)
  t.is(slots.length, 2)
  t.is(slots[0].c.length, slots[1].c.length, 'the two slots are the same size')
  t.alike(Object.keys(JSON.parse(file)).sort(), ['salt', 'slots', 'v'], 'no PIN hash, no hint which slot is which')
})

test('the unlock PIN opens it, the duress PIN says erase, anything else is wrong', async (t) => {
  const dir = await t.tmp()
  const deviceKey = crypto.randomBytes(32)
  const state = { member: SECRET, boards: [], slots: { date: null, used: 0 } }
  new Vault(dir + '/vault', { deviceKey, cost: cheap }).setPins({ unlock: '123456', duress: '654321' }, state)

  const vault = new Vault(dir + '/vault', { deviceKey, cost: cheap })
  t.is(vault.load().status, 'locked')
  t.is(vault.unlock('000000').result, 'wrong')
  t.is(vault.unlock('654321').result, 'duress')
  t.ok(vault.locked, 'the duress PIN opens nothing')
  const res = vault.unlock('123456')
  t.is(res.result, 'unlock')
  t.alike(res.state, state)

  // Saving again keeps both PINs working and the slots the same size
  vault.save({ ...state, boards: Array.from({ length: 200 }, (_, i) => String(i).padStart(64, '0')) })
  const again = new Vault(dir + '/vault', { deviceKey, cost: cheap })
  again.load()
  t.is(again.unlock('654321').result, 'duress')
  t.is(again.unlock('123456').result, 'unlock')
  const { slots } = JSON.parse(fs.readFileSync(dir + '/vault', 'utf8'))
  t.is(slots[0].c.length, slots[1].c.length)
})

test('a copied file is useless without the device key, even with the right PIN', async (t) => {
  const dir = await t.tmp()
  new Vault(dir + '/vault', { deviceKey: crypto.randomBytes(32), cost: cheap }).setPins({ unlock: '123456', duress: '654321' }, { member: SECRET })

  const thief = new Vault(dir + '/vault', { deviceKey: crypto.randomBytes(32), cost: cheap })
  thief.load()
  t.is(thief.unlock('123456').result, 'wrong')
})

test('a locked phone knows nothing and connects to nothing until the PIN', async (t) => {
  const dir = await t.tmp()
  const vaultKey = crypto.randomBytes(32)
  const opts = { tor: { socksPort: 1 }, vaultKey, pinCost: cheap }

  const first = new Phone(dir, opts)
  await first.ready()
  first.state.member = SECRET
  first.state.commitment = '1'
  first.setPins({ unlock: '123456', duress: '654321' })
  await first.close()

  const phone = new Phone(dir, opts)
  t.teardown(() => phone.close())
  await phone.ready()
  t.ok(phone.locked)
  t.is(phone.state.member, null, 'no secret in memory')
  t.is(phone.boards.size, 0, 'no board opened')
  t.is(await phone.checkPin('111111'), 'wrong')
  t.ok(phone.locked)
  t.is(await phone.checkPin('654321'), 'duress')
  t.is(phone.state.member, null)
  t.is(await phone.checkPin('123456'), 'unlock')
  t.is(phone.state.member, SECRET)
})

test('an old plain state.json is sealed and removed', async (t) => {
  const dir = await t.tmp()
  fs.writeFileSync(dir + '/state.json', JSON.stringify({ member: SECRET, commitment: '1', boards: [], pins: { salt: 'aa', unlock: 'bb', duress: 'cc' } }))
  const phone = new Phone(dir, { tor: { socksPort: 1 } })
  t.teardown(() => phone.close())
  await phone.ready()
  t.is(phone.state.member, SECRET)
  t.absent(fs.existsSync(dir + '/state.json'), 'the plain copy is gone')
  t.absent(fs.readFileSync(dir + '/vault', 'utf8').includes(SECRET))
  t.absent(phone.hasPins, 'the old PIN hashes are dropped; PINs are set again')
})
