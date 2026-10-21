import type { RowChange } from '@keiko/core'

const SUBJECT_CHARS = 80

const plain = (text: string) =>
  text
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function nameOf(change: RowChange): string | null {
  const row = (change.after ?? change.before) as Record<string, unknown> | null
  if (!row) return null
  switch (change.table) {
    case 'decks':
    case 'noteTypes':
    case 'presets':
      return typeof row['name'] === 'string' ? row['name'] : null
    case 'topics':
      return typeof row['path'] === 'string' ? row['path'] : null
    case 'materials':
      return typeof row['title'] === 'string' ? row['title'] : null
    case 'notes': {
      const fields = row['fields'] as Record<string, string> | undefined
      const first = Object.values(fields ?? {})
        .map(plain)
        .find(Boolean)
      return first ?? null
    }
    default:
      return null
  }
}

/** Only when it wrote one row of that table. */
export function subjectOf(changes: readonly RowChange[]): string | undefined {
  for (const change of changes) {
    const name = nameOf(change)
    if (name === null) continue
    if (changes.filter((other) => other.table === change.table).length > 1) return undefined
    return name.length > SUBJECT_CHARS ? `${name.slice(0, SUBJECT_CHARS - 1)}…` : name
  }
  return undefined
}
