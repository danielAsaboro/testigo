// The Semaphore circuit ships as two asset files the prover WebView loads.
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)
config.resolver.sourceExts = config.resolver.sourceExts.filter((ext) => ext !== 'wasm')
config.resolver.assetExts.push('wasm', 'zkey')

module.exports = config
