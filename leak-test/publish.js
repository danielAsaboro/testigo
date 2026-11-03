// A full publish from inside the sealed network: build a post with 2 MB of
// media, prove membership, upload over Tor to the seeder's onion, wipe.
import { readFile, writeFile, access } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { Readable } from 'streamx'
import { createMember, createGroup, prove, close } from '@testigo/authorship'
import { Post } from '../src/post.js'
import { uploadPost } from '../src/uploader.js'
import { connectViaSocks } from '../src/tor.js'

const wait = async (file) => {
  for (;;) {
    try {
      return await access(file)
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  }
}

await wait('/out/sniffer-ready')
await wait('/shared/onion')

const onion = (await readFile('/shared/onion', 'utf8')).trim()
const cfg = JSON.parse(await readFile('/shared/group.json', 'utf8'))
const member = createMember(cfg.member)
const group = createGroup(cfg.commitments)

const post = await Post.create('/tmp/post')
await post.addMedia('clip.bin', Readable.from([randomBytes(1024 * 1024), randomBytes(1024 * 1024)]))
const { key, contentHash } = await post.seal({ what: 'Leak test', where: null, when: null })
await post.sign(await prove({ member, group, groupId: cfg.groupId, postKey: key, contentHash }))
await close()

const started = Date.now()
let res = null
// A new onion service takes a while to become reachable. Retry for 5 minutes.
for (let attempt = 1; attempt <= 10 && !res; attempt++) {
  try {
    res = await uploadPost(post, {
      connect: () => connectViaSocks(onion, 7000, { socksHost: process.env.SOCKS_HOST, socksPort: Number(process.env.SOCKS_PORT) })
    })
  } catch (err) {
    console.log(`attempt ${attempt}: ${err.message}`)
    await new Promise((resolve) => setTimeout(resolve, 30_000))
  }
}

await post.wipe()
const result = { ...res, key: key.toString('hex'), seconds: (Date.now() - started) / 1000 }
await writeFile('/out/result.json', JSON.stringify(result, null, 2))
console.log(result)
process.exit(res && res.stored ? 0 : 1)
