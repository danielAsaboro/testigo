// The bridge to the peer. Starts the Bare worklet (worklet/peer.mjs), speaks
// its line-per-message JSON, and hosts the hidden WebView that makes
// Semaphore proofs, because the worklet can't (iOS turns WebAssembly off
// there).
//
// Before the worklet starts, this reads the vault key from the Keychain and
// waits for tor (modules/tor) to bootstrap, then hands both to the worklet as
// its config argument. If tor can't start, the worklet runs without it and
// `tor.error` says why: reading then goes over Hyperswarm and reports go
// straight to the seeder, which shows them this device's address.
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { Asset } from 'expo-asset'
import { File, Paths } from 'expo-file-system'
import { Worklet } from 'react-native-bare-kit'
import * as SecureStore from 'expo-secure-store'
import { getRandomBytes } from 'expo-crypto'
import { onTorStatus, startTor, type TorStatus } from '../modules/tor'
import b4a from 'b4a'
import bundle from '../bundle/worklet.bundle.mjs'
import proverPage from '../bundle/prover.bundle.js'

export type BoardEntry = {
  key: string
  what: string
  where: string | null
  region: string | null
  when: string | null
  tags: string[]
  parent: string | null
  groupId: string | null
  proof: boolean
  witness?: number
  storedAt: number
  media: { path: string; type: string; size: number; hash: string }[]
}

export type GroupInfo = {
  id: string
  name: string
  dailyLimit: number
  editors: number
  count: number
  roots: string[]
  updatedAt: number
  member: boolean
}

export type Check = { id: 'signed' | 'unchanged' | 'witnessed' | 'group'; ok: boolean; reason?: string | null; groupId?: string | null; storedAt?: number | null }

export type Opened = {
  key: string
  post: { what: string; where: string | null; region: string | null; when: string | null; tags: string[]; parent: string | null }
  media: { path: string; type: string; size: number; ok: boolean; uri: string | null }[]
  checks: Check[]
  copies: number
  seeding: boolean
}

export type PeerState = { joined: boolean; group: GroupInfo | null; peers: number; tor?: boolean; boards: string[]; slotsLeft: number; hasPins: boolean }

const SOCKS_PORT = 39050
// Bootstrapping can take a while on a slow network; past this, run without tor
const TOR_TIMEOUT = 120_000
const VAULT_KEY = 'testigo.vaultKey'

type Peer = {
  ready: boolean
  tor: TorStatus
  error: string | null
  state: PeerState | null
  feedVersion: number
  stage: string | null
  call<T = any>(cmd: string, args?: object): Promise<T>
  refresh(): Promise<void>
}

const PeerContext = createContext<Peer | null>(null)

export function usePeer() {
  const peer = useContext(PeerContext)
  if (!peer) throw new Error('usePeer outside PeerProvider')
  return peer
}

export function PeerProvider({ children }: { children: ReactNode }) {
  const worklet = useRef<Worklet | null>(null)
  const calls = useRef(new Map<number, (msg: any) => void>())
  const nextId = useRef(0)
  const web = useRef<WebView | null>(null)
  const proverLoaded = useRef<Promise<void> | null>(null)
  const proverReady = useRef<() => void>(() => {})
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<PeerState | null>(null)
  const [feedVersion, setFeedVersion] = useState(0)
  const [stage, setStage] = useState<string | null>(null)
  const [tor, setTor] = useState<TorStatus>({ progress: 0, socksPort: 0, error: null })

  function write(msg: object) {
    worklet.current?.IPC.write(b4a.from(JSON.stringify(msg) + '\n'))
  }

  function call<T = any>(cmd: string, args: object = {}): Promise<T> {
    const id = ++nextId.current
    return new Promise<T>((resolve, reject) => {
      calls.current.set(id, (msg) => {
        calls.current.delete(id)
        msg.ok ? resolve(msg.result) : reject(new Error(msg.error))
      })
      write({ id, cmd, args })
    })
  }

  // Re-reads the peer's state and makes feed screens fetch again
  async function refresh() {
    setState(await call<PeerState>('state'))
    setFeedVersion((v) => v + 1)
  }

  // The circuit is about 5 MB, so it goes to the page once, on the first proof.
  function loadProver() {
    if (!proverLoaded.current) {
      proverLoaded.current = (async () => {
        const [wasm, zkey] = await Asset.loadAsync([
          require('../assets/semaphore/semaphore-16.wasm'),
          require('../assets/semaphore/semaphore-16.zkey')
        ])
        const read = (a: Asset) => new File(a.localUri!).base64()
        const msg = { cmd: 'load', wasm: await read(wasm), zkey: await read(zkey) }
        await new Promise<void>((resolve) => {
          proverReady.current = resolve
          web.current?.injectJavaScript(`window.handle(${JSON.stringify(msg)});true;`)
        })
      })().catch((err) => {
        proverLoaded.current = null
        throw err
      })
    }
    return proverLoaded.current
  }

  async function prove(id: number, request: object) {
    try {
      await loadProver()
      web.current?.injectJavaScript(`window.handle(${JSON.stringify({ cmd: 'prove', id, ...request })});true;`)
    } catch (err: any) {
      write({ id: ++nextId.current, cmd: 'proved', args: { id, ok: false, error: err.message } })
    }
  }

  function onProverMessage(e: WebViewMessageEvent) {
    const msg = JSON.parse(e.nativeEvent.data)
    if (msg.event === 'loaded') return proverReady.current()
    if (msg.event === 'ready') return
    write({ id: ++nextId.current, cmd: 'proved', args: msg })
  }

  useEffect(() => {
    let w: Worklet | null = null
    let stopped = false
    const sub = onTorStatus((s) => setTor((t) => ({ ...s, error: t.error || s.error })))
    ;(async () => {
      const vaultKey = await deviceKey()
      const config: { vaultKey: string; tor?: { socksPort: number; socksHost: string } } = { vaultKey }
      try {
        const { socksPort } = await withTimeout(startTor(SOCKS_PORT), TOR_TIMEOUT, 'Tor took too long to connect')
        config.tor = { socksPort, socksHost: '127.0.0.1' }
      } catch (err: any) {
        setTor((t) => ({ ...t, error: err.message || String(err) }))
      }
      if (stopped) return
      w = new Worklet()
      w.start('/worklet.bundle', bundle, [Paths.document.uri, JSON.stringify(config)])
      listen(w)
    })().catch((err) => setError(err.message || String(err)))
    return () => {
      stopped = true
      sub.remove()
      w?.terminate()
    }
  }, [])

  function listen(w: Worklet) {
    let buffered = ''
    w.IPC.on('data', (data: unknown) => {
      buffered += b4a.toString(data as Uint8Array)
      let nl
      while ((nl = buffered.indexOf('\n')) !== -1) {
        const msg = JSON.parse(buffered.slice(0, nl))
        buffered = buffered.slice(nl + 1)
        if (msg.event === 'ready') {
          setReady(true)
          refresh()
        } else if (msg.event === 'feed') setFeedVersion((v) => v + 1)
        else if (msg.event === 'peers') setState((s) => (s ? { ...s, peers: msg.count } : s))
        else if (msg.event === 'stage') setStage(msg.stage)
        else if (msg.event === 'error') setError(msg.error)
        else if (msg.event === 'prove') prove(msg.id, msg.request)
        else calls.current.get(msg.id)?.(msg)
      }
    })
    worklet.current = w
  }

  return (
    <PeerContext.Provider value={{ ready, tor, error, state, feedVersion, stage, call, refresh }}>
      {children}
      {/* Hidden, no network: the page only ever hears from this app */}
      <View style={{ width: 0, height: 0, position: 'absolute' }} pointerEvents="none">
        <WebView
          ref={web}
          source={{ html: proverPage }}
          originWhitelist={['about:blank']}
          onMessage={onProverMessage}
          javaScriptEnabled
          incognito
          style={{ width: 1, height: 1 }}
        />
      </View>
    </PeerContext.Provider>
  )
}

// 32 random bytes that seal the vault, kept in this device's Keychain only:
// not in backups, not synced, readable only while the device is unlocked
async function deviceKey() {
  const opts = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
  const saved = await SecureStore.getItemAsync(VAULT_KEY, opts)
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return saved
  const key = b4a.toString(getRandomBytes(32), 'hex')
  await SecureStore.setItemAsync(VAULT_KEY, key, opts)
  return key
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms)
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e))
    )
  })
}
