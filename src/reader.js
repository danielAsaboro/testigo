// Readers use plain Hyperswarm, because reading is far less dangerous than
// writing and video needs the speed. Their IPs are visible to seeders and to
// each other. That is an accepted risk, written down in docs/threat-model.md.
//
// A reader does not seed what it opens unless asked to. Seeding makes you
// visible on the post's topic, so it has to be a choice.

import Corestore from 'corestore'
import Hyperdrive from 'hyperdrive'
import Hyperswarm from 'hyperswarm'
import { verifyPost } from './verify.js'

export class Reader {
  // roots: the group roots this reader trusts. A post from any other group,
  //   or from a removed member, opens but is flagged.
  constructor(dir, { roots = [], limit = 3, swarm = null, bootstrap } = {}) {
    this.store = new Corestore(dir)
    this.swarm = swarm || new Hyperswarm({ bootstrap })
    this.roots = roots
    this.limit = limit
    this.nullifiers = new Map()
    this.swarm.on('connection', (conn) => this.store.replicate(conn))
  }

  async open(key, { seed = false, timeout = 30_000 } = {}) {
    const drive = new Hyperdrive(this.store.session(), key)
    await drive.ready()

    this.swarm.join(drive.discoveryKey, { server: seed, client: true })
    const done = drive.findingPeers()
    this.swarm.flush().then(done, done)

    const verdict = await verifyPost(drive, {
      roots: this.roots,
      limit: this.limit,
      nullifiers: this.nullifiers,
      timeout
    })

    return { drive, ...verdict }
  }

  // Streams a media file. Hypercore verifies each block as it arrives, so
  // playback can start before the download ends.
  createReadStream(drive, path, opts) {
    return drive.createReadStream(path, opts)
  }

  async close() {
    await this.swarm.destroy()
    await this.store.close()
  }
}
