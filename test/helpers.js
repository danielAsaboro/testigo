import net from 'node:net'
import { join } from 'node:path'
import { Readable } from 'streamx'
import { createMember, createGroup, prove } from '@testigo/authorship'
import { Post } from '../src/post.js'

export const GROUP = 'test-group'

export function makeGroup(size = 3) {
  const members = Array.from({ length: size }, () => createMember())
  const group = createGroup(members.map((m) => m.commitment))
  return { members, group }
}

// Builds a signed post with one media file of `size` random bytes.
export async function makePost(t, { member, group, size = 256 * 1024, slot = 0, sign = true }) {
  // A subfolder, since wipe() deletes it and brittle cleans up t.tmp() itself.
  const post = await Post.create(join(await t.tmp(), 'post'))
  await post.addMedia('clip.bin', Readable.from(chunks(size)))
  const { key, contentHash } = await post.seal({ what: 'Checkpoint on the highway', where: 'km 42', when: '2026-11-03' })

  if (sign) {
    await post.sign(await prove({ member, group, groupId: GROUP, postKey: key, contentHash, slot }))
  }
  return post
}

export function tcp(port) {
  return () =>
    new Promise((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1')
      socket.once('connect', () => resolve(socket))
      socket.once('error', reject)
    })
}

// A SOCKS5 server standing in for Tor. It records the hostnames it was asked
// for and sends every connection to `port` on localhost.
export async function fakeSocks(t, port) {
  const requested = []
  const server = net.createServer((client) => {
    client.once('data', () => {
      client.write(Buffer.from([0x05, 0x00]))
      client.once('data', (req) => {
        const len = req[4]
        requested.push({ atyp: req[3], host: req.subarray(5, 5 + len).toString(), port: req.readUInt16BE(5 + len) })
        const upstream = net.connect(port, '127.0.0.1', () => {
          client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]))
          client.pipe(upstream).pipe(client)
        })
        upstream.on('error', () => client.destroy())
        client.on('error', () => upstream.destroy())
      })
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.teardown(() => new Promise((resolve) => server.close(resolve)))
  return { port: server.address().port, requested, server }
}

async function* chunks(size) {
  const chunk = 64 * 1024
  for (let sent = 0; sent < size; sent += chunk) {
    yield Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(Math.min(chunk, size - sent))))
  }
}
