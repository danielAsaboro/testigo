// Spent-nullifier lookups at seeder scale: a Map of decimal strings (before)
// against the flat sorted structure of arrays (after).
//   node --expose-gc bench/nullifiers.js [N]
import crypto from 'hypercore-crypto'
import { NullifierSet } from '../packages/authorship/nullifiers.js'

const N = Number(process.argv[2] || 20000)
const ns = Array.from({ length: N }, () => BigInt('0x' + crypto.randomBytes(31).toString('hex')).toString())
const key = crypto.randomBytes(32)

function measure(label, make) {
  globalThis.gc()
  const before = process.memoryUsage().heapUsed
  const t0 = performance.now()
  const s = make()
  for (const n of ns) if (!s.get(n)) s.set(n, key)
  const t1 = performance.now()
  for (const n of ns) s.get(n)
  const t2 = performance.now()
  globalThis.gc()
  const heap = process.memoryUsage().heapUsed - before
  console.log(JSON.stringify({ label, n: N, insertMs: Math.round(t1 - t0), lookupMs: Math.round(t2 - t1), heapKB: Math.round(heap / 1024) }))
  return s
}
measure('Map of strings', () => new Map())
measure('flat sorted SoA', () => new NullifierSet())
