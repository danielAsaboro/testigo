// The uploader must never load Hyperswarm, HyperDHT or anything that speaks
// the DHT. They put the device's IP in handshakes and announces. This walks
// the uploader's imports and their whole npm dependency tree and fails if any
// of those packages is reachable. The leak test checks the same thing on the
// wire; this one fails in a second, before anything runs.

import test from 'brittle'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const UPLOADER_FILES = ['src/uploader.js', 'src/post.js', 'src/tor.js', 'src/media.js']
const FORBIDDEN = ['hyperswarm', 'hyperdht', 'dht-rpc', '@hyperswarm/dht', 'hyperswarm-dht-relay', 'blind-relay']

test('uploader code cannot reach Hyperswarm or HyperDHT', (t) => {
  const packages = new Set()
  const seen = new Set()
  const queue = UPLOADER_FILES.map((f) => join(ROOT, f))

  while (queue.length) {
    const file = queue.pop()
    if (seen.has(file)) continue
    seen.add(file)

    for (const spec of importsOf(readFileSync(file, 'utf8'))) {
      if (spec.startsWith('node:')) continue
      if (spec.startsWith('.')) queue.push(resolve(dirname(file), spec))
      else if (spec === '@testigo/authorship') queue.push(join(ROOT, 'packages/authorship/index.js'))
      else packages.add(packageName(spec))
    }
  }

  const reachable = dependencyClosure(packages)
  for (const name of FORBIDDEN) t.absent(reachable.has(name), `${name} is not reachable`)
  t.ok(reachable.has('hypercore'), 'sanity: hypercore is reachable')
})

function importsOf(source) {
  return [...source.matchAll(/^\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm)].map((m) => m[1])
}

function packageName(spec) {
  const parts = spec.split('/')
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}

// Follows dependencies through node_modules, nearest copy first, the way
// Node resolves them.
function dependencyClosure(roots) {
  const out = new Set()
  const queue = [...roots].map((name) => ({ name, from: ROOT }))

  while (queue.length) {
    const { name, from } = queue.pop()
    const dir = locate(name, from)
    if (!dir || out.has(name + '@' + dir)) continue
    out.add(name + '@' + dir)
    out.add(name)

    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      queue.push({ name: dep, from: dir })
    }
  }
  return out
}

function locate(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
    if (dir === dirname(dir)) return null
  }
}
