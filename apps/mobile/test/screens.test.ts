// Screens read the stores through named hooks and change them through
// actions. The raw stores and inline selectors stay out of app/.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const root = join(__dirname, '..', 'app')
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : []
  })

test('no screen touches a raw store or selects inline', () => {
  const offenders = files(root).filter((f) => /\b(appStore|peerStore|getState|setState|useStore|usePeerState|setDraft)\b/.test(readFileSync(f, 'utf8')))
  expect(offenders).toEqual([])
})
