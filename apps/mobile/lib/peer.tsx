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
//
// What the peer reports lives in a Zustand store (peer-state.ts), read with
// its named hooks (usePeerReady, useTor...). This file keeps the handles: usePeer() gives `call` and
// `refresh`, which never change, so using them re-renders nothing.
import { createContext, ReactNode, useContext, useEffect, useMemo, useRef } from 'react'
import { View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { Asset } from 'expo-asset'
import { File, Paths } from 'expo-file-system'
import { Worklet } from 'react-native-bare-kit'
import * as SecureStore from 'expo-secure-store'
import { getRandomBytes } from 'expo-crypto'
import { onTorStatus, startTor } from '../modules/tor'
import { createCalls, type Calls } from './calls'
import { failed, received, refreshed, torFailed, torStatus, type PeerState } from './peer-state'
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

export type Check = { id: 'signed' | 'unchanged' | 'witnessed' | 'group'; ok: boolean; reason?: string | null; groupId?: string | null; storedAt?: number | null }

export type Opened = {
  key: string
  post: { what: string; where: string | null; region: string | null; when: string | null; tags: string[]; parent: string | null }
  media: { path: string; type: string; size: number; ok: boolean; uri: string | null }[]
  checks: Check[]
  copies: number
  seeding: boolean
}

export type { GroupInfo, PeerState } from './peer-state'

const SOCKS_PORT = 39050
// Bootstrapping can take a while on a slow network; past this, run without tor
const TOR_TIMEOUT = 120_000
const VAULT_KEY = 'testigo.vaultKey'

type Peer = {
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
  const callsRef = useRef<Calls | null>(null)
  if (!callsRef.current) callsRef.current = createCalls()
  const calls = callsRef.current
  const web = useRef<WebView | null>(null)
  const proverLoaded = useRef<Promise<void> | null>(null)
  const proverReady = useRef<() => void>(() => {})

  function call<T = any>(cmd: string, args: object = {}): Promise<T> {
    return calls.call<T>(cmd, args)
  }

  // Re-reads the peer's state and makes feed screens fetch again
  async function refresh() {
    refreshed(await call<PeerState>('state'))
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
      calls.tell('proved', { id, ok: false, error: err.message })
    }
  }

  function onProverMessage(e: WebViewMessageEvent) {
    const msg = JSON.parse(e.nativeEvent.data)
    if (msg.event === 'loaded') return proverReady.current()
    if (msg.event === 'ready') return
    calls.tell('proved', msg)
  }

  useEffect(() => {
    let w: Worklet | null = null
    let stopped = false
    calls.starting()
    const sub = onTorStatus(torStatus)
    ;(async () => {
      const vaultKey = await deviceKey()
      const config: { vaultKey: string; tor?: { socksPort: number; socksHost: string } } = { vaultKey }
      try {
        const { socksPort } = await withTimeout(startTor(SOCKS_PORT), TOR_TIMEOUT, 'Tor took too long to connect')
        config.tor = { socksPort, socksHost: '127.0.0.1' }
      } catch (err: any) {
        torFailed(err.message || String(err))
      }
      if (stopped) return
      w = new Worklet()
      w.start('/worklet.bundle', bundle, [Paths.document.uri, JSON.stringify(config)])
      listen(w)
    })().catch((err) => {
      failed(err.message || String(err))
      if (!stopped) calls.stopped('Peer failed to start')
    })
    return () => {
      stopped = true
      sub.remove()
      worklet.current = null
      calls.stopped('Peer stopped')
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
        if (msg.event === 'prove') prove(msg.id, msg.request)
        else if (msg.event) {
          received(msg)
          if (msg.event === 'ready') refresh()
        } else calls.settle(msg)
      }
    })
    // The worklet exited on its own (a crash, or iOS ended it); after a
    // terminate from the cleanup above it is no longer current
    w.IPC.on('error', () => {}) // close follows
    w.IPC.on('close', () => {
      if (worklet.current !== w) return
      worklet.current = null
      calls.stopped('Peer stopped')
    })
    worklet.current = w
    calls.running((line) => w.IPC.write(b4a.from(line)))
  }

  // The provider mounts once; its functions only touch refs and the store
  const handles = useMemo(() => ({ call, refresh }), [])

  return (
    <PeerContext.Provider value={handles}>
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
