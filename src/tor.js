// A minimal SOCKS5 client for reaching a seeder's .onion address through a
// local Tor daemon (or Arti).
//
// The hostname goes to Tor as a domain name (address type 3), so Tor resolves
// it inside the network. Never resolve an .onion, or a seeder's clearnet name,
// on the device: a DNS query from the uploader's own resolver is a leak.
//
// RFC 1928 covers the protocol. We only need "no auth" and CONNECT.

import net from 'node:net'
import b4a from 'b4a'

const REPLIES = {
  1: 'general failure',
  2: 'not allowed by ruleset',
  3: 'network unreachable',
  4: 'host unreachable',
  5: 'connection refused',
  6: 'TTL expired',
  7: 'command not supported',
  8: 'address type not supported'
}

export function connectViaSocks(host, port, { socksHost = '127.0.0.1', socksPort = 9050, timeout = 120_000 } = {}) {
  if (net.isIP(socksHost) === 0) throw new Error('Give the SOCKS proxy as an IP address so nothing is looked up locally')
  if (b4a.byteLength(host) > 255) throw new Error('Hostname too long for SOCKS5')

  return new Promise((resolve, reject) => {
    const socket = net.connect(socksPort, socksHost)
    let buffered = b4a.alloc(0)
    let stage = 'greeting'

    socket.setTimeout(timeout, () => fail(new Error('SOCKS connect timed out')))
    socket.on('error', fail)
    socket.on('close', () => fail(new Error('SOCKS proxy closed the connection')))

    socket.once('connect', () => {
      socket.write(b4a.from([0x05, 0x01, 0x00])) // v5, one method, no auth
    })

    socket.on('data', ondata)

    function ondata(data) {
      buffered = b4a.concat([buffered, data])

      if (stage === 'greeting') {
        if (buffered.byteLength < 2) return
        if (buffered[0] !== 0x05 || buffered[1] !== 0x00) return fail(new Error('SOCKS proxy wants authentication'))
        buffered = buffered.subarray(2)
        stage = 'connect'

        const name = b4a.from(host)
        const req = b4a.alloc(7 + name.byteLength)
        req[0] = 0x05 // version
        req[1] = 0x01 // CONNECT
        req[2] = 0x00
        req[3] = 0x03 // domain name
        req[4] = name.byteLength
        name.copy(req, 5)
        req.writeUInt16BE(port, 5 + name.byteLength)
        socket.write(req)
      }

      if (stage === 'connect') {
        const len = replyLength(buffered)
        if (len === -1 || buffered.byteLength < len) return
        if (buffered[1] !== 0x00) return fail(new Error('SOCKS connect failed: ' + (REPLIES[buffered[1]] || buffered[1])))

        const rest = buffered.subarray(len)
        stage = 'open'
        socket.removeListener('data', ondata)
        socket.removeListener('error', fail)
        socket.removeAllListeners('close')
        socket.setTimeout(0)
        if (rest.byteLength) socket.unshift(rest)
        resolve(socket)
      }
    }

    function fail(err) {
      if (stage === 'open' || stage === 'failed') return
      stage = 'failed'
      socket.destroy()
      reject(err)
    }
  })
}

function replyLength(buf) {
  if (buf.byteLength < 5) return -1
  switch (buf[3]) {
    case 0x01:
      return 10
    case 0x03:
      return 7 + buf[4]
    case 0x04:
      return 22
    default:
      return 5 // invalid, let the status byte report it
  }
}
