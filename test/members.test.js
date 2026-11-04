import test from 'brittle'
import Corestore from 'corestore'
import { Identity } from '@semaphore-protocol/identity'
import { createGroup } from '@testigo/authorship'
import { Board } from '../src/board.js'
import { Editor } from '../src/group.js'
import { readGroup, toList, validRoot } from '../src/members.js'

async function setup(t) {
  const store = new Corestore(await t.tmp())
  t.teardown(() => store.close())
  const board = new Board(store.get({ name: 'board' }))
  const editor = new Editor(board, { id: 'g', name: 'G' })
  await editor.ready()
  return { store, board, editor }
}

test('the flat member list matches a Semaphore group built from scratch', async (t) => {
  const { board, editor } = await setup(t)
  const ids = Array.from({ length: 40 }, () => String(new Identity().commitment))
  for (const c of ids) await editor.add(c)

  const g = await readGroup(board, ids[17])
  t.is(g.count, 40)
  t.ok(g.member)
  t.alike(toList(g.flat, g.count), ids)
  t.is(String(createGroup(ids).root), editor.root, 'the in-place tree matches a full rebuild')
})

test('adding keeps earlier roots valid; removing retires all of them', async (t) => {
  const { board, editor } = await setup(t)
  const [a, b, c] = Array.from({ length: 3 }, () => String(new Identity().commitment))
  await editor.add(a)
  const first = editor.root
  await editor.add(b)
  t.ok(await validRoot(board, first), 'a proof made a moment before still passes')
  t.ok(await validRoot(board, editor.root))

  await editor.add(c)
  const beforeRemoval = editor.root
  await editor.remove(c)
  t.absent(await validRoot(board, first))
  t.absent(await validRoot(board, beforeRemoval), 'the removed member’s proofs fail')
  t.ok(await validRoot(board, editor.root))
  t.absent((await readGroup(board, c)).member)
})

test('a restarted editor picks up the same members and root', async (t) => {
  const { store, board, editor } = await setup(t)
  for (let i = 0; i < 5; i++) await editor.add(String(new Identity().commitment))
  const again = new Editor(board, { id: 'g', name: 'G' })
  await again.ready()
  t.is(again.count, 5)
  t.is(again.root, editor.root)
  t.ok(store)
})
