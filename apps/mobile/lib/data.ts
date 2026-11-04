// What the screens read. Real posts come from the peer (boards the phone
// follows, drives it opens); the demo posts in mock.ts show only with
// ?demo=1, so every screen can still be looked at offline.
import { useEffect, useState } from 'react'
import { BoardEntry, Check, Opened, usePeer } from './peer'
import { CheckResult, Post, postById, posts as demoPosts } from './mock'

// Opened drives, kept for this run only: the device stores nothing it shows
const opened = new Map<string, Opened>()

export const isKey = (id: string) => /^[0-9a-f]{64}$/i.test(id)

export function ago(ms: number) {
  const m = Math.max(1, Math.round((Date.now() - ms) / 60_000))
  if (m < 60) return `${m} min`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`
}

function checkResults(checks: Check[], group: string | null): CheckResult[] {
  return checks.map((x): CheckResult => {
    if (x.id === 'signed') return { id: 'signed', ok: x.ok, title: 'Signed by its post key', detail: 'Ed25519 · key used once' }
    if (x.id === 'unchanged')
      return { id: 'unchanged', ok: x.ok, title: x.ok ? 'Unchanged since publishing' : 'A file doesn’t match its hash', detail: 'Every file checked against post.json' }
    if (x.id === 'witnessed') {
      const at = x.storedAt ? new Date(x.storedAt).toTimeString().slice(0, 5) : null
      return x.ok
        ? { id: 'timestamp', ok: true, title: `Stored by a seeder at ${at}`, detail: 'Seeder-signed receipt matches this exact version' }
        : { id: 'timestamp', ok: false, title: 'Not matched to a seeder receipt', detail: x.reason || 'No receipt' }
    }
    return x.ok
      ? { id: 'group', ok: true, title: `Written by a member of ${group || 'the group'}`, detail: 'Semaphore proof · member not revealed' }
      : { id: 'group', ok: false, title: 'Not proven to be from the group', detail: x.reason || 'No group proof' }
  })
}

function toPost(entry: BoardEntry, open: Opened | undefined, all: BoardEntry[], group: string | null): Post {
  return {
    id: entry.key,
    key: entry.key,
    what: entry.what,
    where: entry.where || '',
    region: entry.region || '',
    when: entry.when || '',
    ago: ago(entry.storedAt),
    // Unopened: one empty slot per image, so cards keep their photo layout
    media: open ? (open.media.map((m) => m.uri).filter(Boolean) as string[]) : (entry.media || []).filter((m) => m.type.startsWith('image/')).map(() => ''),
    group: group || entry.groupId || '',
    heldBy: open ? Math.max(1, open.copies) : 1,
    corroborations: all
      .filter((e) => e.parent === entry.key)
      .map((e) => ({ id: e.key, group: group || '', ago: ago(e.storedAt), text: e.what })),
    // Until opened, show what the seeder checked; the verify screen re-checks
    checks: open
      ? checkResults(open.checks, group)
      : checkResults([{ id: 'signed', ok: true }, { id: 'unchanged', ok: true }, { id: 'witnessed', ok: entry.witness !== undefined, storedAt: entry.storedAt }, { id: 'group', ok: entry.proof, reason: entry.proof ? null : 'No group proof' }], group),
    tags: entry.tags || []
  }
}

export function useFeed(demo: boolean) {
  const peer = usePeer()
  const [entries, setEntries] = useState<BoardEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const live = !demo && peer.ready && !!peer.state && peer.state.boards.length > 0

  useEffect(() => {
    if (!live) return
    let cancelled = false
    peer
      .call<BoardEntry[]>('feed')
      .then((e) => !cancelled && (setEntries(e), setError(null)))
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [live, peer.feedVersion])

  // Sample posts only on request (?demo=1); a phone that follows no board
  // shows an empty feed, never someone else's made-up reports
  if (!live) return { live: false, loading: !demo && !peer.ready, posts: demo ? demoPosts : [], error: null, entries: [] as BoardEntry[] }
  const group = peer.state?.group?.name || null
  const top = (entries || []).filter((e) => !e.parent)
  return { live: true, loading: entries === null, posts: top.map((e) => toPost(e, opened.get(e.key), entries || [], group)), error, entries: entries || [] }
}

// One post, opened from its drive (or a demo post by id)
export function usePost(id: string) {
  const peer = usePeer()
  const [open, setOpen] = useState<Opened | undefined>(opened.get(id))
  const [entries, setEntries] = useState<BoardEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const real = isKey(id)

  useEffect(() => {
    if (!real || !peer.ready) return
    let cancelled = false
    peer.call<BoardEntry[]>('feed').then((e) => !cancelled && setEntries(e)).catch(() => {})
    peer
      .call<Opened>('open', { key: id })
      .then((o) => {
        opened.set(id, o)
        if (!cancelled) setOpen(o)
      })
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [id, real, peer.ready])

  if (!real) return { post: postById(id), loading: false, error: null, open: undefined, setOpen }
  const group = peer.state?.group?.name || null
  const entry =
    entries.find((e) => e.key === id) ||
    (open ? ({ key: id, ...open.post, groupId: null, proof: true, storedAt: Date.now(), media: [] } as unknown as BoardEntry) : null)
  return { post: entry ? toPost(entry, open, entries, group) : null, loading: !open && !error, error, open, setOpen }
}

// For feed cards: the first image of a real post, fetched once
export function useThumb(post: Post) {
  const peer = usePeer()
  const [uri, setUri] = useState<string | null>(post.media[0] || opened.get(post.key)?.media.find((m) => m.uri)?.uri || null)
  useEffect(() => {
    if (uri || !isKey(post.key) || !peer.ready) return
    let cancelled = false
    peer
      .call<Opened>('open', { key: post.key })
      .then((o) => {
        opened.set(post.key, o)
        if (!cancelled) setUri(o.media.find((m) => m.uri)?.uri || null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [post.key, peer.ready])
  return uri
}
