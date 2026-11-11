// Sends a finished post to one seeder over a stream you give it.
//
// The uploader never imports Hyperswarm or HyperDHT. Both put the device's IP
// in their handshakes and announces, so an uploader that touched them would
// undo everything Tor does. test/uploader-imports.test.js and the leak test
// keep it that way.
//
// `connect` returns a duplex stream to the seeder. In production that is
// connectViaSocks(onion, port) from tor.js. In tests it is a plain TCP socket.

import { openChannel } from './protocol.js'
import { AUTHORSHIP_FILE } from './post.js'

// delay: ms the seeder should hold the post before listing it
// cover: send a decoy (Post.cover); the seeder answers { stored: false, reason: 'cover' }
export async function uploadPost(post, { connect, delay = 0, cover = false, timeout = 10 * 60_000 } = {}) {
  if (!cover && !(await post.drive.exists(AUTHORSHIP_FILE))) throw new Error('Sign the post before uploading it')

  const socket = await connect()

  // A raw TCP or Tor socket has no Noise layer of its own, so Corestore adds
  // one. Its keypair is fresh for this stream and tied to nothing.
  const stream = post.store.replicate(true)
  socket.pipe(stream).pipe(socket)

  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Seeder did not confirm in time')), timeout)

      const done = (err, res) => {
        clearTimeout(timer)
        if (err) reject(err)
        else resolve(res)
      }

      socket.on('error', done)
      stream.on('error', done)
      stream.on('close', () => done(new Error('Stream closed before the seeder confirmed')))

      const channel = openChannel(stream, {
        onresult({ stored, reason }) {
          done(null, { stored, reason })
        }
      })

      channel.offer.send({ key: post.key, delay, cover })
    })
  } finally {
    stream.destroy()
    socket.destroy()
  }
}
