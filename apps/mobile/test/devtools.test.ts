// In a dev build both stores report to Redux DevTools under their own name,
// with each action named. Without a DevTools connection (Node, production)
// devtools does nothing: the other tests cover that.
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

const sent: { store: string; type: string }[] = []

beforeAll(() => {
  vi.resetModules()
  const g = globalThis as any
  g.__DEV__ = true
  g.window = {
    __REDUX_DEVTOOLS_EXTENSION__: {
      connect: ({ name }: { name: string }) => ({
        init() {},
        send: (action: { type: string }) => sent.push({ store: name, type: action.type }),
        subscribe: () => () => {},
        unsubscribe() {}
      })
    }
  }
})

afterAll(() => {
  const g = globalThis as any
  delete g.__DEV__
  delete g.window
  vi.resetModules()
})

test('actions reach DevTools by name', async () => {
  const app = await import('../lib/store')
  const peer = await import('../lib/peer-state')
  app.toggleMedia('a')
  app.markRecognisable(true)
  app.describe('what', 'Checkpoint')
  peer.received({ event: 'ready' })
  expect(sent).toEqual([
    { store: 'testigo/app', type: 'draft/toggleMedia' },
    { store: 'testigo/app', type: 'draft/markRecognisable' },
    { store: 'testigo/app', type: 'draft/describe/what' },
    { store: 'testigo/peer', type: 'ready' }
  ])
  expect(app.appStore.getState().draft).toMatchObject({ media: ['a'], delay: 'tonight', what: 'Checkpoint' })
})
