// Requests to the worklet waiting for their reply, by id. A handle: it lives
// in a ref in PeerProvider (peer.tsx), never in a store.
//
// While the worklet is starting (the vault key and tor come first, which can
// take minutes), calls wait and are sent once it runs. When it stops, crashes
// or fails to start, every waiting call is rejected, and later calls fail at
// once, so no screen awaits a reply that can no longer come.

type Reply = { id: number; ok: boolean; result?: unknown; error?: string }
type Waiting = { resolve(v: unknown): void; reject(e: Error): void }

export type Calls = ReturnType<typeof createCalls>

export function createCalls() {
  const waiting = new Map<number, Waiting>()
  let nextId = 0
  let state: { is: 'starting'; queued: string[] } | { is: 'running'; write: (line: string) => void } | { is: 'stopped'; reason: string } = { is: 'starting', queued: [] }

  function send(line: string) {
    if (state.is === 'running') state.write(line)
    else if (state.is === 'starting') state.queued.push(line)
  }

  return {
    get waiting() {
      return waiting.size
    },

    // A worklet is on its way: calls wait for it
    starting() {
      if (state.is !== 'starting') state = { is: 'starting', queued: [] }
    },

    // The worklet runs: send what waited, then write straight through
    running(write: (line: string) => void) {
      const queued = state.is === 'starting' ? state.queued : []
      state = { is: 'running', write }
      for (const line of queued) write(line)
    },

    // The worklet is gone: fail every waiting call and every later one
    stopped(reason: string) {
      state = { is: 'stopped', reason }
      const calls = [...waiting.values()]
      waiting.clear()
      for (const call of calls) call.reject(new Error(reason))
    },

    call<T>(cmd: string, args: object = {}): Promise<T> {
      if (state.is === 'stopped') return Promise.reject(new Error(state.reason))
      const id = ++nextId
      return new Promise<T>((resolve, reject) => {
        waiting.set(id, { resolve: resolve as (v: unknown) => void, reject })
        send(JSON.stringify({ id, cmd, args }) + '\n')
      })
    },

    // A message that expects no reply (the prover's answers)
    tell(cmd: string, args: object) {
      send(JSON.stringify({ id: ++nextId, cmd, args }) + '\n')
    },

    // A reply from the worklet; one nobody waits for is ignored
    settle(msg: Reply) {
      const call = waiting.get(msg.id)
      if (!call) return
      waiting.delete(msg.id)
      if (msg.ok) call.resolve(msg.result)
      else call.reject(new Error(msg.error))
    }
  }
}
