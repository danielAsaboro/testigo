// App state that outlives a screen: whether onboarding is done, and the report
// being composed. Nothing here is persisted: the device holds nothing worth
// seizing, so a restart means a fresh start. Don't add persist middleware.
//
// A vanilla Zustand store, so it runs (and is tested) without React Native.
// Screens read it through the named hooks at the bottom and change it only
// through the actions: each action is an event ("media picked", "face
// tapped") and keeps its rule here, reading the current state inside set(),
// never a value a screen captured at render.
import { useStore } from 'zustand'
import { devtools } from 'zustand/middleware'
import { createStore } from 'zustand/vanilla'
import type { Face } from '../modules/face-blur'
import { isKey } from './keys'

export type Delay = 'now' | 'hours' | 'tonight'

export type Prepared = { uri: string; width: number; height: number; faces: Face[] | null; video: boolean }

export type Draft = {
  media: string[]
  // Per picked file: a re-encoded local copy with no metadata, the faces
  // Vision found in it, and the faces the author chose to leave visible
  prepared: Record<string, Prepared>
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

// A report carries at most this many photos or videos
export const MAX_MEDIA = 4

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

const initial = (): State => ({
  onboarded: false,
  group: null,
  region: 'Tamaulipas',
  unlocked: false,
  demo: false,
  delay: 'hours',
  draft: emptyDraft()
})

// __DEV__ is React Native's; under vitest it doesn't exist. devtools does
// nothing unless a Redux DevTools connection is on `window`.
const dev = typeof __DEV__ !== 'undefined' && __DEV__

// Raw store: for tests and non-React code only. Screens use the hooks below.
export const appStore = createStore<State>()(devtools(initial, { name: 'testigo/app', enabled: dev }))

const set = appStore.setState
const edit = (action: string, change: (d: Draft, s: State) => Partial<Draft>) =>
  set((s) => ({ draft: { ...s.draft, ...change(s.draft, s) } }), false, `draft/${action}`)

// --- Draft events (Report screen) ---

// A tap on a roll thumbnail: select it, or unselect it. Past the limit a
// tap does nothing.
export const toggleMedia = (uri: string) =>
  edit('toggleMedia', (d) => ({ media: d.media.includes(uri) ? d.media.filter((m) => m !== uri) : [...d.media, uri].slice(0, MAX_MEDIA) }))

// Files from the camera or the library go first, ahead of what was selected
export const mediaPicked = (uris: string[]) => edit('mediaPicked', (d) => ({ media: [...uris, ...d.media].slice(0, MAX_MEDIA) }))

// The Clean step finished re-encoding one file and looking for faces in it
export const mediaPrepared = (uri: string, prepared: Prepared) => edit('mediaPrepared', (d) => ({ prepared: { ...d.prepared, [uri]: prepared } }))

// Faces are blurred by default; a tap keeps face `i` visible, a second blurs it again
export const toggleFace = (uri: string, i: number) =>
  edit('toggleFace', (d) => {
    const kept = d.unblurred[uri] || []
    return { unblurred: { ...d.unblurred, [uri]: kept.includes(i) ? kept.filter((x) => x !== i) : [...kept, i] } }
  })

// A recognisable place could point to the author, so it waits until after
// midnight. The author can still pick another delay on the Send step.
export const markRecognisable = (recognisable: boolean) =>
  edit('markRecognisable', () => (recognisable ? { recognisable, delay: 'tonight' } : { recognisable }))

export const describe = (field: 'what' | 'where' | 'when', value: string) => edit(`describe/${field}`, () => ({ [field]: value }))

// This report's delay; the default in Settings is chooseDefaultDelay
export const chooseDelay = (delay: Delay) => edit('chooseDelay', () => ({ delay }))

// "Corroborate" on a post: the next report answers it. Demo posts have no
// key to answer, so the report stands alone.
export const corroborate = (post: string) => edit('corroborate', () => ({ parent: isKey(post) ? post : null }))

// A fresh draft that keeps the chosen default delay
export const resetDraft = () => set((s) => ({ draft: emptyDraft(s.delay) }), false, 'draft/reset')

// --- App events ---

// Changes the default; the current draft follows it until media is picked
export const chooseDefaultDelay = (delay: Delay) =>
  set((s) => ({ delay, draft: s.draft.media.length ? s.draft : { ...s.draft, delay } }), false, 'chooseDefaultDelay')

export const chooseRegion = (region: string) => set({ region }, false, 'chooseRegion')

// PINs set during onboarding: the app is open and onboarded
export const finishOnboarding = () => set({ onboarded: true, unlocked: true }, false, 'finishOnboarding')

export const joinGroup = (name: string) => set({ group: name, demo: false }, false, 'joinGroup')

// The right PIN. `joined` false means the duress PIN emptied the peer, so
// the app opens as a fresh install would
export const unlock = (joined: boolean) =>
  set(joined ? { unlocked: true, onboarded: true } : { unlocked: true, onboarded: false, group: null }, false, 'unlock')

// Erase from Settings: back to onboarding, and the unsent draft goes too
export const erase = () => set((s) => ({ onboarded: false, group: null, demo: false, draft: emptyDraft(s.delay) }), false, 'erase')

// ?demo=1. Already in demo mode, nothing changes, so a screen may call this
// while rendering
export const enterDemo = (group: string) => set((s) => (s.demo ? s : { onboarded: true, group, demo: true }), false, 'enterDemo')

// --- Hooks: one value each, so a screen re-renders only when it changes ---

export const useDraft = () => useStore(appStore, (s) => s.draft)
export const useDemo = () => useStore(appStore, (s) => s.demo)
export const useOnboarded = () => useStore(appStore, (s) => s.onboarded)
export const useUnlocked = () => useStore(appStore, (s) => s.unlocked)
export const useRegion = () => useStore(appStore, (s) => s.region)
export const useDefaultDelay = () => useStore(appStore, (s) => s.delay)
