// The upload handshake, as a Protomux channel on the same stream that
// replicates the cores.
//
// Corestore replication never sends core keys, so the uploader has to tell
// the seeder which drive to take. The offer is the drive key, since the
// proof travels inside the drive, plus how long to hold the post back. The
// delay is told to the seeder alone: written into the post, it would let any
// reader subtract it and get the upload time back. The seeder fetches the post, checks its
// proof, downloads every block and only then answers. The uploader can wipe
// its copy once the answer is "stored".
//
// An offer marked `cover` is a decoy: a drive of random bytes the seeder
// downloads and throws away. On the wire it is an upload like any other, so
// seeing a phone send one says nothing about whether it posted.

import Protomux from 'protomux'
import c from 'compact-encoding'

export const PROTOCOL = 'testigo/upload/v2'

const offer = {
  preencode(state, m) {
    c.fixed32.preencode(state, m.key)
    c.uint.preencode(state, m.delay || 0)
    c.bool.preencode(state, !!m.cover)
  },
  encode(state, m) {
    c.fixed32.encode(state, m.key)
    c.uint.encode(state, m.delay || 0)
    c.bool.encode(state, !!m.cover)
  },
  decode(state) {
    return { key: c.fixed32.decode(state), delay: c.uint.decode(state), cover: c.bool.decode(state) }
  }
}

const result = {
  preencode(state, m) {
    c.bool.preencode(state, m.stored)
    c.string.preencode(state, m.reason || '')
  },
  encode(state, m) {
    c.bool.encode(state, m.stored)
    c.string.encode(state, m.reason || '')
  },
  decode(state) {
    const stored = c.bool.decode(state)
    const reason = c.string.decode(state)
    return { stored, reason: reason || null }
  }
}

// `stream` is what store.replicate() returned. Its Protomux lives on the
// underlying Noise stream.
export function openChannel(stream, { onoffer, onresult } = {}) {
  const mux = Protomux.from(stream.noiseStream)

  const channel = mux.createChannel({ protocol: PROTOCOL })
  if (channel === null) throw new Error('Upload channel already open on this stream')

  channel.offer = channel.addMessage({ encoding: offer, onmessage: onoffer })
  channel.result = channel.addMessage({ encoding: result, onmessage: onresult })
  channel.open()

  return channel
}
