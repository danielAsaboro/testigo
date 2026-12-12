// What the screens know about the peer, mirrored from the worklet's events.
// The worklet, its pending calls and the prover WebView are handles, not
// state: they stay in PeerProvider (peer.tsx). Screens read this store one
// slice at a time, so a peer count or a publish stage re-renders only the
// screens that draw it. Mirrored, never persisted.
import { useStore } from 'zustand'
import { devtools } from 'zustand/middleware'
import { createStore } from 'zustand/vanilla'
import { useShallow } from 'zustand/react/shallow'
import type { TorStatus } from '../modules/tor'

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

export type PeerState = { joined: boolean; group: GroupInfo | null; peers: number; tor?: boolean; boards: string[]; slotsLeft: number; hasPins: boolean }

export type PeerSnapshot = {
  ready: boolean
  tor: TorStatus
  error: string | null
  state: PeerState | null
  // bumped when the board changes, so feed screens fetch again
  feedVersion: number
  // the publish step the worklet is on
  stage: string | null
}

// An event line from the worklet (worklet/peer.mjs)
export type PeerEvent =
  | { event: 'ready' }
  | { event: 'feed' }
  | { event: 'peers'; count: number }
  | { event: 'stage'; stage: string }
  | { event: 'error'; error: string }

// __DEV__ is React Native's; under vitest it doesn't exist. devtools does
// nothing unless a Redux DevTools connection is on `window`.
const dev = typeof __DEV__ !== 'undefined' && __DEV__

const initial = (): PeerSnapshot => ({
  ready: false,
  tor: { progress: 0, socksPort: 0, error: null },
  error: null,
  state: null,
  feedVersion: 0,
  stage: null
})

// Raw store: for tests and non-React code only. PeerProvider feeds it through
// the events below; screens read it through the hooks at the bottom.
export const peerStore = createStore<PeerSnapshot>()(devtools(initial, { name: 'testigo/peer', enabled: dev }))

const set = peerStore.setState

// --- Events from the worklet and the tor module (called by peer.tsx) ---

export function received(msg: PeerEvent) {
  if (msg.event === 'ready') set({ ready: true }, false, 'ready')
  else if (msg.event === 'feed') set((s) => ({ feedVersion: s.feedVersion + 1 }), false, 'feed')
  else if (msg.event === 'peers') set((s) => (s.state ? { state: { ...s.state, peers: msg.count } } : s), false, 'peers')
  else if (msg.event === 'stage') set({ stage: msg.stage }, false, 'stage')
  else if (msg.event === 'error') set({ error: msg.error }, false, 'error')
}

// A fresh `state` reply; feed screens fetch again too
export const refreshed = (state: PeerState) => set((s) => ({ state, feedVersion: s.feedVersion + 1 }), false, 'refreshed')

// Progress from the tor module. The first error stays, even if a later
// status clears it
export const torStatus = (status: TorStatus) => set((s) => ({ tor: { ...status, error: s.tor.error || status.error } }), false, 'torStatus')

export const torFailed = (error: string) => set((s) => ({ tor: { ...s.tor, error } }), false, 'torFailed')

export const failed = (error: string) => set({ error }, false, 'failed')

// --- Hooks. Single values are compared as they are; the ones that return an
// object compare it field by field (useShallow), so they re-render only when
// one of those fields changes ---

const useSnapshot = <T,>(select: (s: PeerSnapshot) => T) => useStore(peerStore, select)
const useSnapshotShallow = <T,>(select: (s: PeerSnapshot) => T) => useStore(peerStore, useShallow(select))

export const usePeerReady = () => useSnapshot((s) => s.ready)
export const useJoined = () => useSnapshot((s) => !!s.state?.joined)
export const useGroupName = () => useSnapshot((s) => s.state?.group?.name || null)
export const usePublishStage = () => useSnapshot((s) => s.stage)
// Before the first `state` reply, `state` is null: whether this phone has
// joined isn't known yet
export const usePeerStatus = () => useSnapshotShallow((s) => ({ ready: s.ready, state: s.state }))
export const useQuota = () => useSnapshotShallow((s) => ({ dailyLimit: s.state?.group?.dailyLimit, slotsLeft: s.state?.slotsLeft }))
// `on` only when the worklet itself says it runs through tor
export const useTor = () => useSnapshotShallow((s) => ({ on: !!s.state?.tor, progress: s.tor.progress, error: s.tor.error }))
export const useFeedSource = () =>
  useSnapshotShallow((s) => ({
    ready: s.ready,
    following: !!s.state && s.state.boards.length > 0,
    group: s.state?.group?.name || null,
    feedVersion: s.feedVersion
  }))
