// Every `@deprecated` note names the major version that removes the export.
// The notes went stale once: they named 3.0.0, and both 3.0.0 and 4.0.0
// shipped with the exports still in place. This test fails when the package
// version reaches a planned major version and the export is still there.

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

type Removal = { file: string; major: number }

const root = fileURLToPath(new URL('../..', import.meta.url))
const src = join(root, 'src')

const read = (path: string): string => readFileSync(path, 'utf8')

const packageVersion: string = JSON.parse(read(join(root, 'package.json'))).version
const currentMajor = Number(packageVersion.split('.')[0])

const sources = readdirSync(src)
  .filter((name) => name.endsWith('.ts'))
  .map((file) => ({ file, text: read(join(src, file)) }))

const NOTE = /@deprecated/gu
const PLANNED_NOTE = /@deprecated Will be removed in (\d+)\.0\.0/gu

const count = (pattern: RegExp, text: string): number => Array.from(text.matchAll(pattern)).length

const removals: Removal[] = sources.flatMap(({ file, text }) =>
  Array.from(text.matchAll(PLANNED_NOTE), (match) => ({ file, major: Number(match[1]) }))
)

describe('deprecation plan', () => {
  test('every @deprecated note names the major version that removes the export', () => {
    const unplanned = sources
      .filter(({ text }) => count(NOTE, text) !== count(PLANNED_NOTE, text))
      .map(({ file }) => file)
    assert.deepEqual(unplanned, [], 'start each note with "@deprecated Will be removed in N.0.0."')
  })

  test('no removal is planned for a major version that the package has reached', () => {
    const overdue = removals.filter(({ major }) => major <= currentMajor)
    assert.deepEqual(
      overdue,
      [],
      `the package is at ${packageVersion}: remove these exports, or change the plan in their notes`
    )
  })
})
