import { beforeEach, expect, test } from 'vitest'
import { peerStore, type PeerState } from '../lib/peer-state'

const { received, refreshed, torStatus, torFailed } = peerStore.getState()
const joined: PeerState = { joined: true, group: null, peers: 0, boards: ['a'], slotsLeft: 3, hasPins: true }

beforeEach(() => peerStore.setState(peerStore.getInitialState(), true))

test('worklet events update the snapshot', () => {
  received({ event: 'ready' })
  received({ event: 'stage', stage: 'upload' })
  received({ event: 'feed' })
  received({ event: 'error', error: 'boom' })
  expect(peerStore.getState()).toMatchObject({ ready: true, stage: 'upload', feedVersion: 1, error: 'boom' })
})

test('a peer count waits for the first state', () => {
  received({ event: 'peers', count: 4 })
  expect(peerStore.getState().state).toBeNull()
  refreshed(joined)
  received({ event: 'peers', count: 4 })
  expect(peerStore.getState().state).toEqual({ ...joined, peers: 4 })
})

test('a refresh makes feed screens fetch again', () => {
  refreshed(joined)
  refreshed(joined)
  expect(peerStore.getState().feedVersion).toBe(2)
})

test('a tor failure is kept while progress keeps coming', () => {
  torStatus({ progress: 40, socksPort: 0, error: null })
  torFailed('Tor took too long to connect')
  torStatus({ progress: 60, socksPort: 0, error: null })
  expect(peerStore.getState().tor).toEqual({ progress: 60, socksPort: 0, error: 'Tor took too long to connect' })
})
