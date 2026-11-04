/* global Bare, BareKit */
// The worklet's entry. It installs error reporting, then loads the peer, so
// even a module that fails to load is reported instead of aborting the app
// with no message. Errors go to the app and to Documents/testigo/errors.log.
import fs from 'bare-fs'

const root = decodeURIComponent(Bare.argv[0].replace(/^file:\/\//, '')).replace(/\/$/, '') + '/testigo'

Bare.on('unhandledRejection', report).on('uncaughtException', report)

function report(err) {
  try {
    fs.mkdirSync(root, { recursive: true })
    fs.appendFileSync(`${root}/errors.log`, `${new Date().toISOString()} ${(err && err.stack) || err}\n`)
  } catch {}
  BareKit.IPC.write(Buffer.from(JSON.stringify({ event: 'error', error: String((err && err.message) || err) }) + '\n'))
}

import('./peer.mjs').catch(report)
