// The join handshake and invite codes. No Semaphore import, so the phone's
// worklet can use it. See group.js for the editor's side.

import Protomux from 'protomux'
import c from 'compact-encoding'
import b4a from 'b4a'

export const JOIN_PROTOCOL = 'testigo/join/v1'

const request = {
  preencode(state, m) {
    c.fixed(16).preencode(state, m.token)
    c.string.preencode(state, m.commitment)
  },
  encode(state, m) {
    c.fixed(16).encode(state, m.token)
    c.string.encode(state, m.commitment)
  },
  decode(state) {
    return { token: c.fixed(16).decode(state), commitment: c.string.decode(state) }
  }
}

const answer = {
  preencode(state, m) {
    c.bool.preencode(state, m.ok)
    c.string.preencode(state, m.reason || '')
  },
  encode(state, m) {
    c.bool.encode(state, m.ok)
    c.string.encode(state, m.reason || '')
  },
  decode(state) {
    const ok = c.bool.decode(state)
    const reason = c.string.decode(state)
    return { ok, reason: reason || null }
  }
}

// tg-<board key><token>, hex. Short enough for a QR code.
export function encodeInvite(boardKey, token) {
  return 'tg-' + b4a.toString(b4a.concat([boardKey, token]), 'hex')
}

export function decodeInvite(code) {
  const hex = String(code).trim().replace(/^tg-/, '')
  if (!/^[0-9a-f]{96}$/i.test(hex)) return null
  const buf = b4a.from(hex, 'hex')
  return { boardKey: buf.subarray(0, 32), token: buf.subarray(32) }
}

// Both sides open the channel on every connection; only the side holding an
// invite sends a request.
export function openJoinChannel(stream, { onrequest, onanswer } = {}) {
  const mux = Protomux.from(stream.noiseStream || stream)
  const channel = mux.createChannel({ protocol: JOIN_PROTOCOL })
  if (channel === null) return null
  channel.request = channel.addMessage({ encoding: request, onmessage: onrequest })
  channel.answer = channel.addMessage({ encoding: answer, onmessage: onanswer })
  channel.open()
  return channel
}

