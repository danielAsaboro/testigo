import { expect, test } from 'vitest'
import { createCalls } from '../lib/calls'

// The pending-call map PeerProvider keeps for the worklet: a call waiting for
// its reply must fail, not hang, when the worklet goes away

function running() {
  const calls = createCalls()
  const lines: { id: number; cmd: string; args: object }[] = []
  calls.running((line) => lines.push(JSON.parse(line)))
  return { calls, lines }
}

test('a reply settles its call', async () => {
  const { calls, lines } = running()
  const feed = calls.call<string[]>('feed')
  calls.settle({ id: lines[0].id, ok: true, result: ['a'] })
  await expect(feed).resolves.toEqual(['a'])
  expect(calls.waiting).toBe(0)
})

test('an error reply rejects with the worklet’s message', async () => {
  const { calls, lines } = running()
  const pin = calls.call('checkPin', { pin: '1234' })
  calls.settle({ id: lines[0].id, ok: false, error: 'locked' })
  await expect(pin).rejects.toThrow('locked')
})

test('stopping rejects every waiting call, and later calls fail at once', async () => {
  const { calls } = running()
  const a = calls.call('feed')
  const b = calls.call('open', { key: 'k' })
  calls.stopped('Peer stopped')
  await expect(a).rejects.toThrow('Peer stopped')
  await expect(b).rejects.toThrow('Peer stopped')
  expect(calls.waiting).toBe(0)
  await expect(calls.call('state')).rejects.toThrow('Peer stopped')
})

test('a reply after the stop is ignored', async () => {
  const { calls, lines } = running()
  const a = calls.call('feed')
  calls.stopped('Peer stopped')
  calls.settle({ id: lines[0].id, ok: true, result: [] })
  await expect(a).rejects.toThrow('Peer stopped')
})

test('calls made while the worklet starts wait for it, then go out in order', async () => {
  const calls = createCalls()
  const pin = calls.call<'unlock'>('checkPin', { pin: '1234' })
  calls.tell('proved', { id: 7, ok: true })
  const lines: { id: number; cmd: string }[] = []
  calls.running((line) => lines.push(JSON.parse(line)))
  expect(lines.map((l) => l.cmd)).toEqual(['checkPin', 'proved'])
  calls.settle({ id: lines[0].id, ok: true, result: 'unlock' })
  await expect(pin).resolves.toBe('unlock')
})

test('a worklet that never starts rejects the calls waiting for it', async () => {
  const calls = createCalls()
  const pin = calls.call('checkPin', { pin: '1234' })
  calls.stopped('Peer failed to start')
  await expect(pin).rejects.toThrow('Peer failed to start')
})

test('a remount starts over: calls wait again for the new worklet', async () => {
  const calls = createCalls()
  calls.stopped('Peer stopped')
  calls.starting()
  const state = calls.call('state')
  const lines: { id: number }[] = []
  calls.running((line) => lines.push(JSON.parse(line)))
  calls.settle({ id: lines[0].id, ok: true, result: { joined: true } })
  await expect(state).resolves.toEqual({ joined: true })
})
