import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP, KINDS, parseKind } from './changelog/kinds.ts'

const dir = join(import.meta.dirname, '..', '.changeset')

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
