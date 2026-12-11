import { beforeEach, expect, test } from 'vitest'
import { appStore, enterDemo, erase, finishOnboarding, getState, joinGroup, resetDraft, setDelay, setDraft, unlock } from '../lib/store'

beforeEach(() => appStore.setState(appStore.getInitialState(), true))

test('a fresh launch is locked, not onboarded, with an empty draft', () => {
  const s = getState()
  expect(s).toMatchObject({ onboarded: false, unlocked: false, group: null, demo: false, delay: 'hours' })
  expect(s.draft).toMatchObject({ media: [], what: '', delay: 'hours', parent: null, recognisable: null })
})

test('setDraft merges a patch and leaves the rest of the draft alone', () => {
  setDraft({ what: 'Checkpoint', where: 'Reynosa' })
  setDraft({ media: ['file:///a.jpg'] })
  expect(getState().draft).toMatchObject({ what: 'Checkpoint', where: 'Reynosa', media: ['file:///a.jpg'], delay: 'hours' })
})

test('resetDraft empties the draft but keeps the chosen default delay', () => {
  setDelay('tonight')
  setDraft({ what: 'Checkpoint', media: ['file:///a.jpg'], parent: 'ab'.repeat(32), delay: 'now' })
  resetDraft()
  expect(getState().draft).toEqual({ media: [], prepared: {}, unblurred: {}, recognisable: null, what: '', where: '', when: '', delay: 'tonight', parent: null })
  expect(getState().delay).toBe('tonight')
})

test('a new default delay reaches the draft only until media is picked', () => {
  setDelay('now')
  expect(getState().draft.delay).toBe('now')
  setDraft({ media: ['file:///a.jpg'], delay: 'tonight' })
  setDelay('hours')
  expect(getState().delay).toBe('hours')
  expect(getState().draft.delay).toBe('tonight')
})

test('finishing onboarding opens the app', () => {
  joinGroup('Frontera Norte')
  finishOnboarding()
  expect(getState()).toMatchObject({ onboarded: true, unlocked: true, group: 'Frontera Norte' })
})

test('the unlock PIN opens the app as it was', () => {
  appStore.setState({ onboarded: true, group: 'Frontera Norte' })
  unlock(true)
  expect(getState()).toMatchObject({ unlocked: true, onboarded: true, group: 'Frontera Norte' })
})

test('the duress PIN opens the app as a fresh install', () => {
  appStore.setState({ onboarded: true, group: 'Frontera Norte' })
  unlock(false)
  expect(getState()).toMatchObject({ unlocked: true, onboarded: false, group: null })
})

test('erase goes back to onboarding and drops the unsent draft', () => {
  enterDemo('Frontera Norte')
  setDelay('tonight')
  setDraft({ what: 'Checkpoint', media: ['file:///a.jpg'] })
  erase()
  expect(getState()).toMatchObject({ onboarded: false, group: null, demo: false, delay: 'tonight' })
  expect(getState().draft).toMatchObject({ media: [], what: '', delay: 'tonight' })
})

test('joining a real group leaves demo mode', () => {
  enterDemo('Frontera Norte')
  expect(getState()).toMatchObject({ demo: true, onboarded: true })
  joinGroup('Valle')
  expect(getState()).toMatchObject({ demo: false, group: 'Valle' })
})
