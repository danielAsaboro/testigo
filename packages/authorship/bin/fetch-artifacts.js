#!/usr/bin/env node
// Downloads the Semaphore proving files once, on a safe network, before the
// app is ever used to post. Generating a proof without them makes the
// Semaphore library fetch them from snark-artifacts.pse.dev on the spot,
// which would leak the uploader's IP outside Tor.

import { mkdir } from 'node:fs/promises'
import { createWriteStream, existsSync } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { ARTIFACTS_DIR, TREE_DEPTH, artifactPaths } from '../index.js'

const VERSION = '4.13.0' // matches what @semaphore-protocol/proof@4.14 asks for
const base = `https://snark-artifacts.pse.dev/semaphore/${VERSION}/semaphore-${TREE_DEPTH}`

await mkdir(ARTIFACTS_DIR, { recursive: true })
const paths = artifactPaths()

for (const [ext, path] of Object.entries(paths)) {
  if (existsSync(path)) {
    console.log('have', path)
    continue
  }
  const res = await fetch(`${base}.${ext}`)
  if (!res.ok) throw new Error(`Failed to fetch ${base}.${ext}: ${res.status}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(path))
  console.log('saved', path)
}
