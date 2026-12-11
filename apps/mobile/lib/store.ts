// App state that outlives a screen: whether onboarding is done, and the report
// being composed. Nothing here is persisted: the device holds nothing worth
// seizing, so a restart means a fresh start. Don't add persist middleware.
//
// A vanilla Zustand store, so it runs (and is tested) without React Native.
// Every change goes through an action below; screens subscribe to the slice
// they draw with useStore.
import { useStore as useZustand } from 'zustand'
import { createStore } from 'zustand/vanilla'
import { useShallow } from 'zustand/react/shallow'
import type { Face } from '../modules/face-blur'

export type Delay = 'now' | 'hours' | 'tonight'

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
  delay: Delay
  // the post this report corroborates
  parent: string | null
}

export type State = {
  onboarded: boolean
  group: string | null
  region: string
  // set by the lock screen; a restart locks again
  unlocked: boolean
  // ?demo=1: show the sample posts even when following real boards
  demo: boolean
  // the default publish delay a new draft starts with
  delay: Delay
  draft: Draft
}

export type Actions = {
  setDraft(patch: Partial<Draft>): void
  // A fresh draft that keeps the chosen default delay
  resetDraft(): void
  // Changes the default; the current draft follows it until media is picked
  setDelay(delay: Delay): void
  setRegion(region: string): void
  // PINs set during onboarding: the app is open and onboarded
  finishOnboarding(): void
  joinGroup(name: string): void
  // The right PIN. `joined` false means the duress PIN emptied the peer, so
  // the app opens as a fresh install would
  unlock(joined: boolean): void
  // Erase from Settings: back to onboarding, and the unsent draft goes too
  erase(): void
  enterDemo(group: string): void
}

const emptyDraft = (delay: Delay = 'hours'): Draft => ({
  media: [],
  prepared: {},
  unblurred: {},
  recognisable: null,
  what: '',
  where: '',
  when: '',
  delay,
  parent: null
})

export const appStore = createStore<State & Actions>()((set, get) => ({
  onboarded: false,
  group: null,
  region: 'Tamaulipas',
  unlocked: false,
  demo: false,
  delay: 'hours',
  draft: emptyDraft(),

  setDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
  resetDraft: () => set({ draft: emptyDraft(get().delay) }),
  setDelay: (delay) => set((s) => ({ delay, draft: s.draft.media.length ? s.draft : { ...s.draft, delay } })),
  setRegion: (region) => set({ region }),
  finishOnboarding: () => set({ onboarded: true, unlocked: true }),
  joinGroup: (name) => set({ group: name, demo: false }),
  unlock: (joined) => set(joined ? { unlocked: true, onboarded: true } : { unlocked: true, onboarded: false, group: null }),
  erase: () => set((s) => ({ onboarded: false, group: null, demo: false, draft: emptyDraft(s.delay) })),
  enterDemo: (group) => set({ onboarded: true, group, demo: true })
}))

// Actions are stable, so they can be called from handlers and effects
// without subscribing to anything
export const { setDraft, resetDraft, setDelay, setRegion, finishOnboarding, joinGroup, unlock, erase, enterDemo } = appStore.getState()

export const getState = appStore.getState

// Subscribe to one slice. A selector that builds an object is compared field
// by field, so the screen re-renders only when one of those fields changes.
export function useStore<T>(select: (s: State) => T): T {
  return useZustand(appStore, useShallow(select))
}
