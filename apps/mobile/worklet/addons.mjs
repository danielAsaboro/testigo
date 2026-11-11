// Linked on their own: the bundle reaches these only through the builtin map
// ('crypto', 'buffer', and 'net' for src/tor.js), and bare-link stops at the
// first bare builtin it can't resolve (@zk-kit/utils imports 'crypto'). See
// scripts/link.sh.
import 'bare-crypto'
import 'bare-buffer'
import 'bare-net'
