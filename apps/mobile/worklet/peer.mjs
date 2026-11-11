/* global Bare, BareKit */
// The iPad's peer: src/phone.js in a Bare worklet, speaking one JSON message
// per line with the screens (lib/peer.tsx).
//
// App → peer:  { id, cmd, args }      peer → app: { id, ok, result | error }
// Events:      { event: 'ready' | 'feed' | 'peers' | 'stage' | 'prove' | 'error' }
//
// Proofs need WebAssembly, which iOS turns off here, so publish() asks the
// app for one (a `prove` event) and the app answers with `proved`.
import 'bare-encoding/global'
import b4a from 'b4a'
import { Phone } from '../../../src/phone.js'

const { IPC } = BareKit
const root = decodeURIComponent(Bare.argv[0].replace(/^file:\/\//, '')).replace(/\/$/, '') + '/testigo'
const proofs = new Map()
let nextProof = 0
// The app passes its settings as a second argument, as JSON:
//   tor: { socksPort, socksHost }  the Tor client the app runs. With it,
//        nothing leaves this phone except through Tor.
//   minGroup: members a group needs before a report goes out unasked
// Until the app ships a Tor client there is no `tor`, and reports go straight
// to the seeder (allowDirect), which shows the seeder this phone's address.
const config = Bare.argv[1] ? JSON.parse(Bare.argv[1]) : {}
let phone = start()

function start() {
  const p = new Phone(root, {
    prove: proveInApp,
    tor: config.tor || null,
    allowDirect: !config.tor,
    minGroup: config.minGroup ?? 5,
    // 32 bytes the app keeps in the Keychain; without it the vault is sealed by the PINs alone
    vaultKey: config.vaultKey ? b4a.from(config.vaultKey, 'hex') : null
  })
  p.startCover()
  // Hyperswarm emits 'update' often; tell the app only when something changed,
  // and coalesce board appends into one 'feed' event per tick
  let lastPeers = -1
  let feedQueued = false
  p.on('feed', () => {
    if (feedQueued) return
    feedQueued = true
    setTimeout(() => {
      feedQueued = false
      send({ event: 'feed' })
    }, 250)
  })
  p.on('peers', (count) => {
    if (count === lastPeers) return
    lastPeers = count
    send({ event: 'peers', count })
  })
  return p
}

const commands = {
  async state() {
    // Locked: the phone can't tell the screens anything, only that a PIN is due
    if (phone.locked) return { locked: true, joined: true, hasPins: true, group: null, peers: 0, tor: !!phone.tor, boards: [], slotsLeft: 0 }
    const g = await phone.group()
    // The member buffer stays in the worklet: the screens need the count
    const group = g && { ...g, flat: undefined }
    return { joined: phone.joined, group, peers: phone.peers, tor: !!phone.tor, boards: phone.state.boards, slotsLeft: await phone.slotsLeft(), hasPins: phone.hasPins }
  },
  join: async ({ code }) => {
    const g = await phone.join(code)
    return g && { ...g, flat: undefined }
  },
  follow: ({ board }) => phone.follow(board).then(() => true),
  feed: () => phone.feed(),
  refresh: () => phone.refresh().then(() => true),
  async open({ key }) {
    const res = await phone.open(key)
    // Images go to the screens as data URIs; other media as size only
    const media = res.media.map(({ data, ...m }) => ({
      ...m,
      uri: data && m.type.startsWith('image/') ? `data:${m.type};base64,${b4a.toString(data, 'base64')}` : null
    }))
    return { ...res, media, seeding: phone.seeding.has(key) }
  },
  async thumb({ key }) {
    const t = await phone.thumb(key)
    return t && `data:${t.type};base64,${b4a.toString(t.data, 'base64')}`
  },
  seed: ({ key, on }) => phone.seed(key, on),
  setPins: (pins) => phone.setPins(pins),
  // The duress PIN wipes everything and answers like a fresh install would
  async checkPin({ pin }) {
    const res = await phone.checkPin(pin)
    if (res === 'duress') {
      await commands.erase()
      return 'unlock'
    }
    return res
  },
  async publish({ draft }) {
    const media = draft.media.map((m) => ({ name: m.name, type: m.type, data: b4a.from(m.base64, 'base64') }))
    return phone.publish({ ...draft, media }, { onstage: (stage) => send({ event: 'stage', stage }) })
  },
  async erase() {
    await phone.erase()
    phone = start()
    await phone.ready()
    return true
  },
  proved({ id, ok, proof, error }) {
    const p = proofs.get(id)
    if (!p) return null
    proofs.delete(id)
    ok ? p.resolve(proof) : p.reject(new Error(error))
    return null
  }
}

function proveInApp(request) {
  const id = ++nextProof
  return new Promise((resolve, reject) => {
    proofs.set(id, { resolve, reject })
    send({ event: 'prove', id, request })
  })
}

let buffered = ''
IPC.on('data', (data) => {
  buffered += b4a.toString(data)
  let nl
  while ((nl = buffered.indexOf('\n')) !== -1) {
    const line = buffered.slice(0, nl)
    buffered = buffered.slice(nl + 1)
    if (line) onmessage(JSON.parse(line))
  }
})

async function onmessage({ id, cmd, args }) {
  try {
    if (!commands[cmd]) throw new Error('Unknown command ' + cmd)
    const result = await commands[cmd](args || {})
    if (cmd !== 'proved') send({ id, ok: true, result })
  } catch (err) {
    send({ id, ok: false, error: err.message })
  }
}

function send(msg) {
  IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
}

await phone.ready()
send({ event: 'ready' })
