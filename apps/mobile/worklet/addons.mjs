// Linked on their own: the bundle reaches these only through the builtin map
// ('crypto', 'buffer'), and bare-link stops at the first bare builtin it
// can't resolve (@zk-kit/utils imports 'crypto'). See scripts/link.sh.
import 'bare-crypto'
import 'bare-buffer'
