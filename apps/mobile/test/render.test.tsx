// @vitest-environment happy-dom
// Screens subscribe to slices: a change elsewhere in the store must not
// re-render them, and an object selector must not re-render on every change.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { appStore, setDraft, setRegion, useStore } from '../lib/store'
import { peerStore, usePeerState } from '../lib/peer-state'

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

test('an object selector re-renders only when one of its fields changes', () => {
  const r = counter(() => useStore((s) => ({ demo: s.demo, onboarded: s.onboarded })))
  expect(r.count).toBe(1)
  act(() => setDraft({ what: 'Checkpoint' }))
  act(() => setRegion('Sonora'))
  expect(r.count).toBe(1)
  act(() => appStore.getState().finishOnboarding())
  expect(r.count).toBe(2)
  expect(r.value).toEqual({ demo: false, onboarded: true })
})

test('typing in the draft re-renders draft readers, not the rest', () => {
  const draft = counter(() => useStore((s) => s.draft.what))
  act(() => setDraft({ what: 'C' }))
  act(() => setDraft({ what: 'Ch' }))
  expect(draft.count).toBe(3)
  expect(draft.value).toBe('Ch')
})

test('peer chatter does not re-render a screen that reads only `ready`', () => {
  const r = counter(() => usePeerState((s) => s.ready))
  const { received } = peerStore.getState()
  act(() => received({ event: 'stage', stage: 'upload' }))
  act(() => received({ event: 'feed' }))
  expect(r.count).toBe(1)
  act(() => received({ event: 'ready' }))
  expect(r.count).toBe(2)
})
