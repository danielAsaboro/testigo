// Bare has no Node builtins. Map them to bare-* modules for the worklet
// bundle, so src/ can import 'fs' and 'events' and run in both.
const fs = require('fs')
const path = require('path')

const imports = require('../node_modules/bare-node-runtime/imports.json')
fs.writeFileSync(path.join(__dirname, '..', 'imports.json'), JSON.stringify(imports, null, 2) + '\n')
