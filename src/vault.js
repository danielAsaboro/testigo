// What the phone keeps about its owner (the member's secret, the boards it
// follows, how many reports it sent today), sealed in one file.
//
// With PINs set the file holds two slots of the same size, in an order that
// says nothing: one opens with the unlock PIN and holds the state, the other
// opens with the duress PIN and holds an order to erase. Neither PIN, nor a
// hash of one, is stored: a PIN is right when a slot opens. So whoever takes
// the file can't tell a wrong PIN from the duress one without trying it, and
// can't read that this phone belongs to a member, or that it reported today.
//
// Each slot's key is Argon2id of the PIN, hashed together with a device key
// the app keeps in the iOS Keychain (this device only). Guessing six digits
// is cheap against Argon2 alone, so the device key is what stops an offline
// search of a copied file; Argon2 slows down whoever has both.
//
// Before PINs are set, the state is sealed under the device key alone.

import fs from '#fs'
import sodium from 'sodium-universal'
import b4a from 'b4a'

const BLOCK = 4096
// About a fifth of a second and 64 MB on a phone
export const PIN_COST = { ops: 3, mem: 64 * 1024 * 1024 }

export class Vault {
  constructor(file, { deviceKey = null, cost = PIN_COST } = {}) {
    this.file = file
    this.deviceKey = deviceKey || b4a.alloc(32)
    this.cost = cost
    this.header = null // what is on disk
    this.key = null // the unlock slot's key, once open
    this.duressKey = null
  }

  // 'none' (no file yet), 'open' (no PINs: state returned) or 'locked'
  load() {
    try {
      this.header = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch {
      this.header = null
      return { status: 'none', state: null }
    }
    if (this.header.slots) return { status: 'locked', state: null }
    const plain = open(this._plainKey(), this.header.box)
    if (!plain) throw new Error('This phone’s saved data can’t be opened: its key is missing or changed')
    return { status: 'open', state: plain.state }
  }

  get hasPins() {
    return !!(this.header && this.header.slots)
  }

  get locked() {
    return this.hasPins && !this.key
  }

  // { result: 'unlock', state } | { result: 'duress' } | { result: 'wrong' }
  unlock(pin) {
    if (!this.hasPins) return { result: 'wrong' }
    const key = this._pinKey(pin, b4a.from(this.header.salt, 'hex'))
    for (const slot of this.header.slots) {
      const plain = open(key, slot)
      if (!plain) continue
      if (plain.duress) return { result: 'duress' }
      this.key = key
      this.duressKey = b4a.from(plain.duressKey, 'hex')
      return { result: 'unlock', state: plain.state }
    }
    return { result: 'wrong' }
  }

  setPins({ unlock, duress }, state) {
    if (String(unlock) === String(duress)) throw new Error('The two PINs must differ')
    const salt = b4a.alloc(sodium.crypto_pwhash_SALTBYTES)
    sodium.randombytes_buf(salt)
    this.key = this._pinKey(unlock, salt)
    this.duressKey = this._pinKey(duress, salt)
    this.header = { v: 1, salt: b4a.toString(salt, 'hex'), slots: [] }
    this.save(state)
  }

  save(state) {
    if (this.locked) throw new Error('Unlock first')
    if (this.hasPins) {
      // Both slots are rewritten every time, at the same size, in a fresh
      // random order. The duress key rides inside the unlock slot for that.
      const real = seal(this.key, { state, duressKey: b4a.toString(this.duressKey, 'hex') })
      const decoy = seal(this.duressKey, { duress: true }, real.bytes)
      delete real.bytes
      delete decoy.bytes
      const first = sodium.randombytes_uniform(2) === 0
      this.header.slots = first ? [real, decoy] : [decoy, real]
    } else {
      const box = seal(this._plainKey(), { state })
      delete box.bytes
      this.header = { v: 1, box }
    }
    // Write beside, then swap in, so a crash never leaves half a file
    fs.writeFileSync(this.file + '.new', JSON.stringify(this.header))
    fs.renameSync(this.file + '.new', this.file)
  }

  _plainKey() {
    const key = b4a.alloc(32)
    sodium.crypto_generichash(key, b4a.concat([b4a.from('testigo/vault/no-pin'), this.deviceKey]))
    return key
  }

  _pinKey(pin, salt) {
    const stretched = b4a.alloc(32)
    sodium.crypto_pwhash(stretched, b4a.from(String(pin)), salt, this.cost.ops, this.cost.mem, sodium.crypto_pwhash_ALG_ARGON2ID13)
    const key = b4a.alloc(32)
    sodium.crypto_generichash(key, b4a.concat([stretched, this.deviceKey]))
    return key
  }
}

// JSON, space-padded to whole blocks (at least `bytes`), then secretbox
function seal(key, value, bytes = 0) {
  let text = JSON.stringify(value)
  const length = Math.max(bytes, Math.ceil((b4a.byteLength(text) + 1) / BLOCK) * BLOCK)
  text = text.padEnd(text.length + length - b4a.byteLength(text), ' ')
  const plain = b4a.from(text)
  const nonce = b4a.alloc(sodium.crypto_secretbox_NONCEBYTES)
  sodium.randombytes_buf(nonce)
  const cipher = b4a.alloc(plain.byteLength + sodium.crypto_secretbox_MACBYTES)
  sodium.crypto_secretbox_easy(cipher, plain, nonce, key)
  return { n: b4a.toString(nonce, 'hex'), c: b4a.toString(cipher, 'base64'), bytes: length }
}

function open(key, box) {
  try {
    const cipher = b4a.from(box.c, 'base64')
    const plain = b4a.alloc(cipher.byteLength - sodium.crypto_secretbox_MACBYTES)
    if (!sodium.crypto_secretbox_open_easy(plain, cipher, b4a.from(box.n, 'hex'), key)) return null
    return JSON.parse(b4a.toString(plain))
  } catch {
    return null
  }
}
