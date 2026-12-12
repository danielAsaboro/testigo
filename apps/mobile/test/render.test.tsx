// @vitest-environment happy-dom
// Screens subscribe through named hooks: a change elsewhere in the store must
// not re-render them, and a hook returning an object must not re-render on
// every change.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { appStore, chooseRegion, describe, finishOnboarding, useDraft, useOnboarded } from '../lib/store'
import { peerStore, received, refreshed, usePeerReady, useTor } from '../lib/peer-state'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

let root: ReturnType<typeof createRoot>
beforeEach(() => {
  appStore.setState(appStore.getInitialState(), true)
  peerStore.setState(peerStore.getInitialState(), true)
  root = createRoot(document.createElement('div'))
})
afterEach(() => act(() => root.unmount()))

function counter(hook: () => unknown) {
  const renders = { count: 0, value: undefined as unknown }
  function Probe() {
    renders.value = hook()
    renders.count++
    return null
  }
  act(() => root.render(<Probe />))
  return renders
}

test('a single-value hook re-renders only when its value changes', () => {
  const r = counter(useOnboarded)
  expect(r.count).toBe(1)
  act(() => describe('what', 'Checkpoint'))
  act(() => chooseRegion('Sonora'))
  expect(r.count).toBe(1)
  act(() => finishOnboarding())
  expect(r.count).toBe(2)
  expect(r.value).toBe(true)
})

test('typing in the draft re-renders draft readers', () => {
  const draft = counter(useDraft)
  act(() => describe('what', 'C'))
  act(() => describe('what', 'Ch'))
  expect(draft.count).toBe(3)
  expect((draft.value as any).what).toBe('Ch')
})

test('peer chatter does not re-render a screen that reads only `ready`', () => {
  const r = counter(usePeerReady)
  act(() => received({ event: 'stage', stage: 'upload' }))
  act(() => received({ event: 'feed' }))
  expect(r.count).toBe(1)
  act(() => received({ event: 'ready' }))
  expect(r.count).toBe(2)
})

test('an object hook re-renders only when one of its fields changes', () => {
  const r = counter(useTor)
  act(() => received({ event: 'feed' }))
  act(() => refreshed({ joined: true, group: null, peers: 0, boards: [], slotsLeft: 3, hasPins: true }))
  expect(r.count).toBe(1)
  act(() => refreshed({ joined: true, group: null, peers: 0, tor: true, boards: [], slotsLeft: 3, hasPins: true }))
  expect(r.count).toBe(2)
  expect(r.value).toEqual({ on: true, progress: 0, error: null })
})
