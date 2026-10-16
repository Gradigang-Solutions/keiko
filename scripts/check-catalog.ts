// Fails when a registered command or query id is missing from docs/commands/, when its documented
// properties (and a setting's scope) aren't the registry's, or when a command or setting has no
// English title in @keiko/i18n (i18n.md). Ids documented but not built yet are only counted: the
// catalog runs ahead of the code.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { commands, queries, settingKeys, settingSpecs, type SettingKey } from '@keiko/commands'
import { en } from '@keiko/i18n'

const docsDir = join(import.meta.dirname, '..', 'docs', 'commands')
/** Each documented id, with its row's Properties cell and, for a setting, its Scope cell. */
const documented = new Map<string, { properties: string | undefined; scope: string | undefined }>()
for (const file of readdirSync(docsDir).filter((name) => name.endsWith('.md'))) {
  let columns: string[] = []
  for (const line of readFileSync(join(docsDir, file), 'utf8').split('\n')) {
    if (!line.startsWith('|')) {
      columns = []
      continue
    }
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim())
    const id = /^`([\w.]+)`$/.exec(cells[0] ?? '')?.[1]
    if (!id) {
      if (cells[0] === 'Command' || cells[0] === 'Query') columns = cells
      continue
    }
    const cell = (name: string) => {
      const index = columns.indexOf(name)
      return index < 0 ? undefined : cells[index]
    }
    documented.set(id, { properties: cell('Properties'), scope: cell('Scope') })
  }
}

/** A definition's properties as the catalog writes them. */
function propertiesOf(definition: {
  writes?: boolean
  undo?: false
  confirm?: true
  long?: true
  ai: string
}) {
  return [
    definition.writes ? 'writes' : null,
    definition.writes && definition.undo === false ? 'no undo' : null,
    definition.confirm ? 'confirm' : null,
    definition.long ? 'long' : null,
    `ai: ${definition.ai}`,
  ]
    .filter(Boolean)
    .join(', ')
}

const wrong = [...commands, ...queries].flatMap((definition) => {
  const row = documented.get(definition.id)
  if (!row) return []
  const expected = propertiesOf(definition)
  const errors =
    row.properties === expected
      ? []
      : [`  ${definition.id}: ${row.properties} (expected ${expected})`]
  const key = /^settings\.(.+)\.set$/.exec(definition.id)?.[1] as SettingKey | undefined
  const scope = key && settingSpecs[key]?.scope
  if (scope && row.scope !== scope) {
    errors.push(`  ${definition.id}: scope ${row.scope} (expected ${scope})`)
  }
  return errors
})

const registered = [...commands, ...queries].map((definition) => definition.id)
const missing = registered.filter((id) => !documented.has(id))
const pending = [...documented.keys()].filter((id) => !registered.includes(id))

console.log(
  `${registered.length} registered, ${documented.size} documented, ${pending.length} not built yet`,
)
if (missing.length > 0) {
  console.error(
    `Registered but missing from docs/commands/:\n${missing.map((id) => `  ${id}`).join('\n')}`,
  )
  process.exit(1)
}
if (wrong.length > 0) {
  console.error(`Properties in docs/commands/ that aren't the registry's:\n${wrong.join('\n')}`)
  process.exit(1)
}

const titles = new Set(Object.keys(en))
const untitled = [
  ...commands.map((command) => `command.${command.id}`),
  ...settingKeys.map((key) => `setting.${key}`),
].filter((key) => !titles.has(key))
if (untitled.length > 0) {
  console.error(
    `Missing from @keiko/i18n's English catalog:\n${untitled.map((key) => `  ${key}`).join('\n')}`,
  )
  process.exit(1)
}
