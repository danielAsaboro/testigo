// App state that outlives a screen: whether onboarding is done, and the report
// being composed. Nothing here is persisted: the device holds nothing worth
// seizing, so a restart means a fresh start.
import { useSyncExternalStore } from 'react'
import type { Face } from '../modules/face-blur'

export type Draft = {
  media: string[]
  // Per picked file: a re-encoded local copy with no metadata, the faces
  // Vision found in it, and the faces the author chose to leave visible
  prepared: Record<string, { uri: string; width: number; height: number; faces: Face[] | null; video: boolean }>
  unblurred: Record<string, number[]>
  recognisable: boolean | null
  what: string
  where: string
  when: string
  delay: 'now' | 'hours' | 'tonight'
  // the post this report corroborates
  parent: string | null
}

type State = {
  onboarded: boolean
  group: string | null
  region: string
  // set by the lock screen; a restart locks again
  unlocked: boolean
  // ?demo=1: show the sample posts even when following real boards
  demo: boolean
  delay: Draft['delay']
  draft: Draft
}

const emptyDraft = (): Draft => ({
  media: [],
  prepared: {},
  unblurred: {},
  recognisable: null,
  what: '',
  where: '',
  when: '',
  delay: 'hours',
  parent: null
})

let state: State = { onboarded: false, group: null, region: 'Tamaulipas', unlocked: false, demo: false, delay: 'hours', draft: emptyDraft() }
const listeners = new Set<() => void>()

export function setState(patch: Partial<State>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export function setDraft(patch: Partial<Draft>) {
  setState({ draft: { ...state.draft, ...patch } })
}

export function resetDraft() {
  setState({ draft: { ...emptyDraft(), delay: state.delay } })
}

export function getState() {
  return state
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => select(state)
  )
}
