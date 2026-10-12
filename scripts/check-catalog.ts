// Fails when a registered command or query id is missing from docs/commands/, or a command or
// setting has no English title in @keiko/i18n (i18n.md). Ids documented but not built yet are
// only counted: the catalog runs ahead of the code.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { commands, queries, settingKeys } from '@keiko/commands'
import { en } from '@keiko/i18n'

const docsDir = join(import.meta.dirname, '..', 'docs', 'commands')
const documented = new Set<string>()
for (const file of readdirSync(docsDir).filter((name) => name.endsWith('.md'))) {
  for (const match of readFileSync(join(docsDir, file), 'utf8').matchAll(/^\| `([\w.]+)` \|/gm)) {
    documented.add(match[1]!)
  }
}

const registered = [...commands, ...queries].map((definition) => definition.id)
const missing = registered.filter((id) => !documented.has(id))
const pending = [...documented].filter((id) => !registered.includes(id))

console.log(
  `${registered.length} registered, ${documented.size} documented, ${pending.length} not built yet`,
)
if (missing.length > 0) {
  console.error(
    `Registered but missing from docs/commands/:\n${missing.map((id) => `  ${id}`).join('\n')}`,
  )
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
