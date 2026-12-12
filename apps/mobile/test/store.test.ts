import { beforeEach, expect, test } from 'vitest'
import {
  appStore,
  chooseDefaultDelay,
  chooseDelay,
  chooseRegion,
  corroborate,
  describe,
  enterDemo,
  erase,
  finishOnboarding,
  joinGroup,
  markRecognisable,
  mediaPicked,
  mediaPrepared,
  resetDraft,
  toggleFace,
  toggleMedia,
  unlock,
  type Prepared
} from '../lib/store'

const state = appStore.getState
const draft = () => appStore.getState().draft
const photo = (uri: string): Prepared => ({ uri: uri + '.clean.jpg', width: 4, height: 3, faces: [], video: false })
const KEY = 'ab'.repeat(32)

beforeEach(() => appStore.setState(appStore.getInitialState(), true))

test('a fresh launch is locked, not onboarded, with an empty draft', () => {
  expect(state()).toMatchObject({ onboarded: false, unlocked: false, group: null, demo: false, delay: 'hours' })
  expect(draft()).toMatchObject({ media: [], what: '', delay: 'hours', parent: null, recognisable: null })
})

// --- Rules moved out of the Report screen ---

test('a tap on a thumbnail selects it, a second tap unselects it', () => {
  toggleMedia('a')
  toggleMedia('b')
  expect(draft().media).toEqual(['a', 'b'])
  toggleMedia('a')
  expect(draft().media).toEqual(['b'])
})

test('a report holds at most 4 files: a fifth tap does nothing', () => {
  for (const uri of ['a', 'b', 'c', 'd', 'e']) toggleMedia(uri)
  expect(draft().media).toEqual(['a', 'b', 'c', 'd'])
})

test('picked files go first and push the oldest selection past the limit', () => {
  toggleMedia('roll1')
  toggleMedia('roll2')
  mediaPicked(['cam1', 'cam2', 'cam3'])
  expect(draft().media).toEqual(['cam1', 'cam2', 'cam3', 'roll1'])
})

test('a prepared file is recorded under its original uri', () => {
  mediaPrepared('a', photo('a'))
  expect(draft().prepared).toEqual({ a: photo('a') })
})

test('a tap on a face keeps it visible, a second tap blurs it again', () => {
  toggleFace('a', 0)
  toggleFace('a', 2)
  toggleFace('b', 1)
  expect(draft().unblurred).toEqual({ a: [0, 2], b: [1] })
  toggleFace('a', 0)
  expect(draft().unblurred).toEqual({ a: [2], b: [1] })
})

test('a recognisable place waits until after midnight; the author can still change it', () => {
  chooseDelay('now')
  markRecognisable(false)
  expect(draft()).toMatchObject({ recognisable: false, delay: 'now' })
  markRecognisable(true)
  expect(draft()).toMatchObject({ recognisable: true, delay: 'tonight' })
  chooseDelay('hours')
  expect(draft()).toMatchObject({ recognisable: true, delay: 'hours' })
})

test('describing the report edits one field and leaves the rest alone', () => {
  toggleMedia('a')
  describe('what', 'Checkpoint')
  describe('where', 'Reynosa')
  describe('when', '22:40')
  expect(draft()).toMatchObject({ what: 'Checkpoint', where: 'Reynosa', when: '22:40', media: ['a'], delay: 'hours' })
})

test('corroborating a real post answers it; a demo post has no key to answer', () => {
  corroborate(KEY)
  expect(draft().parent).toBe(KEY)
  corroborate('demo-3')
  expect(draft().parent).toBeNull()
})

// --- The lost-tap race: actions read current state, not a render's copy ---

test('two taps before a re-render both land', () => {
  // The screen used to spread the `draft` it rendered with, so the second
  // tap overwrote the first. Both calls here see the same rendered draft.
  const rendered = draft()
  toggleMedia('a')
  toggleMedia('b')
  toggleFace('a', 0)
  toggleFace('a', 1)
  expect(rendered.media).toEqual([])
  expect(draft().media).toEqual(['a', 'b'])
  expect(draft().unblurred).toEqual({ a: [0, 1] })
})

test('files finishing preparation together are all kept', () => {
  toggleMedia('a')
  toggleMedia('b')
  // Each prepare() resolves on its own; the second must not drop the first
  mediaPrepared('a', photo('a'))
  mediaPrepared('b', photo('b'))
  expect(Object.keys(draft().prepared)).toEqual(['a', 'b'])
})

test('a field typed while a file is being prepared survives', () => {
  describe('what', 'Checkpoint')
  mediaPrepared('a', photo('a'))
  expect(draft()).toMatchObject({ what: 'Checkpoint', prepared: { a: photo('a') } })
})

// --- App events ---

test('resetDraft empties the draft but keeps the chosen default delay', () => {
  chooseDefaultDelay('tonight')
  toggleMedia('a')
  describe('what', 'Checkpoint')
  corroborate(KEY)
  chooseDelay('now')
  resetDraft()
  expect(draft()).toEqual({ media: [], prepared: {}, unblurred: {}, recognisable: null, what: '', where: '', when: '', delay: 'tonight', parent: null })
  expect(state().delay).toBe('tonight')
})

test('a new default delay reaches the draft only until media is picked', () => {
  chooseDefaultDelay('now')
  expect(draft().delay).toBe('now')
  mediaPicked(['a'])
  chooseDelay('tonight')
  chooseDefaultDelay('hours')
  expect(state().delay).toBe('hours')
  expect(draft().delay).toBe('tonight')
})

test('choosing a region', () => {
  chooseRegion('Sonora')
  expect(state().region).toBe('Sonora')
})

test('finishing onboarding opens the app', () => {
  joinGroup('Frontera Norte')
  finishOnboarding()
  expect(state()).toMatchObject({ onboarded: true, unlocked: true, group: 'Frontera Norte' })
})

test('the unlock PIN opens the app as it was', () => {
  appStore.setState({ onboarded: true, group: 'Frontera Norte' })
  unlock(true)
  expect(state()).toMatchObject({ unlocked: true, onboarded: true, group: 'Frontera Norte' })
})

test('the duress PIN opens the app as a fresh install', () => {
  appStore.setState({ onboarded: true, group: 'Frontera Norte' })
  unlock(false)
  expect(state()).toMatchObject({ unlocked: true, onboarded: false, group: null })
})

test('erase goes back to onboarding and drops the unsent draft', () => {
  enterDemo('Frontera Norte')
  chooseDefaultDelay('tonight')
  toggleMedia('a')
  describe('what', 'Checkpoint')
  erase()
  expect(state()).toMatchObject({ onboarded: false, group: null, demo: false, delay: 'tonight' })
  expect(draft()).toMatchObject({ media: [], what: '', delay: 'tonight' })
})

test('joining a real group leaves demo mode', () => {
  enterDemo('Frontera Norte')
  expect(state()).toMatchObject({ demo: true, onboarded: true })
  joinGroup('Valle')
  expect(state()).toMatchObject({ demo: false, group: 'Valle' })
})

test('entering demo mode twice changes nothing the second time', () => {
  // The tabs layout calls it while rendering, on every render
  enterDemo('Frontera Norte')
  let changes = 0
  const stop = appStore.subscribe(() => changes++)
  enterDemo('Frontera Norte')
  stop()
  expect(changes).toBe(0)
})
