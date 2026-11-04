// Lists native addons the worklet bundle expects that bare-link didn't produce.
// Any missing one aborts the app at launch with no message.
const fs = require('fs')
const path = require('path')

const bundle = fs.readFileSync(path.join(__dirname, '..', 'bundle', 'worklet.bundle.mjs'), 'utf8')
const wanted = new Set((bundle.match(/linked:[a-z0-9.@-]+\.framework/g) || []).map((s) => s.slice(7, -10)))
const dir = path.join(__dirname, '..', 'node_modules', 'react-native-bare-kit', 'ios', 'addons')
const have = new Set(fs.readdirSync(dir).map((f) => f.replace(/\.xcframework$/, '')))
const missing = [...wanted].filter((name) => !have.has(name))

if (missing.length) {
  console.error('Not linked:', missing.join(', '))
  process.exit(1)
}
console.log(`All ${wanted.size} addons linked`)
