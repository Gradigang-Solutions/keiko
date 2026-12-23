import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isRange, readRelease } from '@keiko/data'
import { APP, KINDS, parseKind } from './changelog/kinds.ts'

const root = join(import.meta.dirname, '..')
const dir = join(root, '.changeset')

const manifest = JSON.parse(readFileSync(join(root, 'release', 'package.json'), 'utf8'))
const unreadable = Object.entries(readRelease(manifest).compatibility).filter(
  ([, range]) => !isRange(range),
)
if (unreadable.length > 0) {
  console.error('release/package.json states a range that can’t be read:')
  for (const [side, range] of unreadable) console.error(`  compatibility.${side}: ${range}`)
  process.exit(1)
}

const missing = readdirSync(dir)
  .filter((file) => file.endsWith('.md') && file !== 'README.md')
  .filter((file) => {
    const [, front = '', summary = ''] = readFileSync(join(dir, file), 'utf8').split(/^---\s*$/m)
    const forApp = front
      .split('\n')
      .some((line) => line.trim().replace(/^["']|["']?\s*:.*$/g, '') === APP)
    return forApp && !parseKind(summary.trim()).kind
  })

if (missing.length > 0) {
  const kinds = KINDS.map((kind) => `${kind.id}:`).join(', ')
  console.error(`An ${APP} changeset starts with its kind (${kinds}):`)
  for (const file of missing) console.error(`  .changeset/${file}`)
  process.exit(1)
}
