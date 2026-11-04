// Bundles prover/prover.js for the hidden WebView and copies the Semaphore
// circuit into assets/, so the app ships everything it needs to prove offline.
//
// Output: bundle/prover.bundle.js (the page's HTML as a string) and
// assets/semaphore/semaphore-16.{wasm,zkey}.

import { build } from 'esbuild'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))

const { outputFiles } = await build({
  entryPoints: [here('../prover/prover.js')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'safari16',
  minify: true,
  // Semaphore lives in the repo root's node_modules.
  nodePaths: [here('../node_modules'), here('../../../node_modules')],
  define: { 'process.browser': 'true', 'process.env.NODE_DEBUG': 'false' },
  logLevel: 'warning'
})

const script = outputFiles[0].text.replaceAll('</script', '<\\/script')
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${script}</script></body></html>`

await mkdir(here('../bundle'), { recursive: true })
await writeFile(here('../bundle/prover.bundle.js'), `export default ${JSON.stringify(html)}\n`)

const circuit = here('../../../packages/authorship/artifacts/')
await mkdir(here('../assets/semaphore'), { recursive: true })
for (const ext of ['wasm', 'zkey']) {
  await copyFile(`${circuit}semaphore-16.${ext}`, here(`../assets/semaphore/semaphore-16.${ext}`))
}

console.log(`prover: ${(html.length / 1024).toFixed(0)} KB page, circuit copied`)
