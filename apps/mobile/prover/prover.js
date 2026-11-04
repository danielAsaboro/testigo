// Runs in a hidden WebView. iOS turns WebAssembly off for the Bare worklet,
// but WebKit keeps it on, so Semaphore proofs are made here, on the device.
// Nothing leaves the phone: the page has no network access and only talks to
// the app through postMessage.
//
// The app sends { cmd: 'load', wasm, zkey } once (base64), then
// { cmd: 'prove', id, member, commitments, message, scope } per post or vote.

import { generateProof } from '@semaphore-protocol/proof'
import { Identity } from '@semaphore-protocol/identity'
import { Group } from '@semaphore-protocol/group'

const TREE_DEPTH = 16
let artifacts = null

window.handle = async (msg) => {
  if (msg.cmd === 'load') {
    artifacts = { wasm: fromBase64(msg.wasm), zkey: fromBase64(msg.zkey) }
    return send({ event: 'loaded' })
  }
  if (msg.cmd !== 'prove') return
  try {
    if (!artifacts) throw new Error('prover not loaded yet')
    const proof = await generateProof(
      Identity.import(msg.member),
      new Group(msg.commitments.map(BigInt)),
      BigInt(msg.message),
      BigInt(msg.scope),
      TREE_DEPTH,
      artifacts
    )
    send({ id: msg.id, ok: true, proof })
  } catch (err) {
    send({ id: msg.id, ok: false, error: String((err && err.message) || err) })
  }
}

send({ event: 'ready' })

function send(msg) {
  window.ReactNativeWebView.postMessage(JSON.stringify(msg))
}

function fromBase64(text) {
  const bin = atob(text)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
