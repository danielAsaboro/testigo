// What the screens know about the peer, mirrored from the worklet's events.
// The worklet, its pending calls and the prover WebView are handles, not
// state: they stay in PeerProvider (peer.tsx). Screens read this store one
// slice at a time, so a peer count or a publish stage re-renders only the
// screens that draw it.
import { useStore } from 'zustand'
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

export type PeerActions = {
  received(msg: PeerEvent): void
  // A fresh `state` reply; feed screens fetch again too
  refreshed(state: PeerState): void
  // Progress from the tor module. The first error stays, even if a later
  // status clears it
  torStatus(status: TorStatus): void
  torFailed(error: string): void
  failed(error: string): void
}

export const peerStore = createStore<PeerSnapshot & PeerActions>()((set) => ({
  ready: false,
  tor: { progress: 0, socksPort: 0, error: null },
  error: null,
  state: null,
  feedVersion: 0,
  stage: null,

  received: (msg) => {
    if (msg.event === 'ready') set({ ready: true })
    else if (msg.event === 'feed') set((s) => ({ feedVersion: s.feedVersion + 1 }))
    else if (msg.event === 'peers') set((s) => (s.state ? { state: { ...s.state, peers: msg.count } } : s))
    else if (msg.event === 'stage') set({ stage: msg.stage })
    else if (msg.event === 'error') set({ error: msg.error })
  },
  refreshed: (state) => set((s) => ({ state, feedVersion: s.feedVersion + 1 })),
  torStatus: (status) => set((s) => ({ tor: { ...status, error: s.tor.error || status.error } })),
  torFailed: (error) => set((s) => ({ tor: { ...s.tor, error } })),
  failed: (error) => set({ error })
}))

export function usePeerState<T>(select: (s: PeerSnapshot) => T): T {
  return useStore(peerStore, useShallow(select))
}
