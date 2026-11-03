// Runs inside Bare on the iPad. React Native sends a post key; this opens the
// post's Hyperdrive over Hyperswarm, checks every media file against the
// hashes in post.json, and sends the post back.
//
// Not checked here yet: the Semaphore group proof. snarkjs doesn't run on
// Bare, so the app says so instead of claiming the post is from a vetted
// group. Hypercore still verifies every block against the post's signed tree.
//
// Storage is the temp folder: the reader keeps no history of what it opened.

const Corestore = require('corestore')
const Hyperdrive = require('hyperdrive')
const Hyperswarm = require('hyperswarm')
const crypto = require('hypercore-crypto')
const b4a = require('b4a')
const os = require('bare-os')
const path = require('bare-path')

const { IPC } = BareKit

const store = new Corestore(path.join(os.tmpdir(), 'testigo-' + Date.now()))
const swarm = new Hyperswarm()
swarm.on('connection', (conn) => store.replicate(conn))
swarm.on('update', () => send({ type: 'peers', count: swarm.connections.size }))

let buffered = ''
IPC.on('data', (data) => {
  buffered += b4a.toString(data)
  let i
  while ((i = buffered.indexOf('\n')) !== -1) {
    const line = buffered.slice(0, i)
    buffered = buffered.slice(i + 1)
    if (line) onmessage(JSON.parse(line)).catch((err) => send({ type: 'error', message: err.message }))
  }
})

async function onmessage(msg) {
  if (msg.type === 'open') await open(msg.key.trim())
}

async function open(hex) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('A post key is 64 hex characters')
  send({ type: 'status', text: 'Looking for peers' })

  const drive = new Hyperdrive(store.session(), b4a.from(hex, 'hex'))
  await drive.ready()

  swarm.join(drive.discoveryKey, { server: false, client: true })
  const done = drive.findingPeers()
  swarm.flush().then(done, done)

  await drive.update({ wait: true })
  const raw = await drive.get('/post.json', { wait: true, timeout: 30000 })
  if (!raw) throw new Error('No peer has this post right now')

  const post = JSON.parse(b4a.toString(raw))
  send({ type: 'status', text: 'Downloading ' + post.media.length + ' file(s)' })

  const media = []
  for (const m of post.media) {
    const buf = await drive.get(m.path, { wait: true, timeout: 120000 })
    const ok = !!buf && b4a.toString(crypto.hash(buf), 'hex') === m.hash
    const image = ok && m.type.startsWith('image/') ? 'data:' + m.type + ';base64,' + b4a.toString(buf, 'base64') : null
    media.push({ path: m.path, type: m.type, size: m.size, ok, image })
  }

  const hasProof = await drive.exists('/authorship.json')
  send({ type: 'post', post: { what: post.what, where: post.where, when: post.when, tags: post.tags }, media, hasProof })
}

function send(msg) {
  IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
}
