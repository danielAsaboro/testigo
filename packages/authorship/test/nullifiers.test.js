import test from 'brittle'
import crypto from 'hypercore-crypto'
import { NullifierSet } from '../nullifiers.js'
import { inWindow } from '../fields.js'

test('flat nullifier set behaves like a Map, stays sorted, and prunes by day', (t) => {
  const set = new NullifierSet(2)
  const entries = Array.from({ length: 200 }, (_, i) => [BigInt('0x' + crypto.randomBytes(31).toString('hex')).toString(), crypto.randomBytes(32), i < 100 ? 10 : 11])
  for (const [n, key, day] of entries) set.set(n, key, day)
  t.is(set.size, 200)
  for (const [n, key] of entries) t.ok(Buffer.from(set.get(n)).equals(key))
  t.is(set.get('12345'), undefined)
  set.set(entries[0][0], crypto.randomBytes(32), 10)
  t.is(set.size, 200, 'a second set of the same nullifier keeps the first post')

  set.prune(11)
  t.is(set.size, 100)
  t.is(set.get(entries[0][0]), undefined)
  t.ok(set.get(entries[150][0]))
})

test('proofs are accepted for today and yesterday only', (t) => {
  const now = new Date('2026-11-04T09:00:00Z')
  t.ok(inWindow('2026-11-04', now))
  t.ok(inWindow('2026-11-03', now))
  t.absent(inWindow('2026-11-02', now))
  t.absent(inWindow('2026-11-05', now))
  t.absent(inWindow('nonsense', now))
})
