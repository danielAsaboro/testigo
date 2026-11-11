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

// tg-<board key><token>, hex, then ~<onion host>:<port> when the group's
// seeder has an onion address. Short enough for a QR code. The onion has to
// travel in the invite: a phone that only ever talks over Tor has no other
// way to find the seeder the first time.
export function encodeInvite(boardKey, token, onion = null) {
  return 'tg-' + b4a.toString(b4a.concat([boardKey, token]), 'hex') + (onion ? '~' + onion : '')
}

export function decodeInvite(code) {
  const m = /^(?:tg-)?([0-9a-f]{96})(?:~(.+))?$/i.exec(String(code).trim())
  if (!m) return null
  const onion = m[2] ? parseOnion(m[2]) : null
  if (m[2] && !onion) return null
  const buf = b4a.from(m[1], 'hex')
  return { boardKey: buf.subarray(0, 32), token: buf.subarray(32), onion }
}

// 'host:port' to { host, port }, or null
export function parseOnion(text) {
  const m = /^([a-z0-9.-]{1,253}):(\d{1,5})$/i.exec(String(text || ''))
  if (!m || Number(m[2]) > 65535) return null
  return { host: m[1].toLowerCase(), port: Number(m[2]) }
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

