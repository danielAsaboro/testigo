import test from 'brittle'
import Corestore from 'corestore'
import b4a from 'b4a'
import { Board } from '../src/board.js'

test('a post and its lookup entry land in one append', async (t) => {
  const store = new Corestore(await t.tmp())
  t.teardown(() => store.close())
  const board = new Board(store.get({ name: 'board' }))
  await board.ready()

  await board.add(b4a.alloc(32, 0), { title: 'first post', storedAt: 1000 }) // writes the header too

  let appends = 0
  board.bee.core.on('append', () => appends++)
  const key = b4a.alloc(32, 1)
  await board.add(key, { title: 'flooded road', storedAt: 2000 })

  t.is(appends, 1, 'one append for both entries')
  t.ok(await board.has(key))
  t.is((await board.list())[0].title, 'flooded road')
})
