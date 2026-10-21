import type { RebuildProgress, WriteRun } from '../store.ts'
import {
  isSynced,
  type CardRow,
  type NoteRow,
  type RowChange,
  type WriteTables,
} from '../tables.ts'
import { deriveSchedules, rebuildSchedules } from './schedules.ts'

export { BUCKET_MS } from './buckets.ts'

// Bump when `derive` computes something different from the same rows (ts-fsrs included):
// devices then rebuild the derived tables.
export const DERIVED_VERSION = 5

const sameTags = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((tag, i) => tag === b[i])

// A deleted card keeps the tags it had, so its reviews still count where they did. A synced
// card can arrive already carrying its note's new tags.
async function copyNoteTags(changes: readonly RowChange[], tables: WriteTables) {
  const retagged = new Set<string>()
  const notes = new Map<string, NoteRow>()
  const cardIds = new Set<string>()
  for (const change of changes) {
    if (change.table === 'notes') {
      const note = change.after as NoteRow | null
      const before = change.before as NoteRow | null
      if (note && !(before && sameTags(before.tags, note.tags))) notes.set(note.id, note)
    } else if (change.table === 'cards' && change.after) {
      cardIds.add(change.id)
      const before = change.before as CardRow | null
      const after = change.after as CardRow
      if (before && !sameTags(before.tags, after.tags)) retagged.add(change.id)
    }
  }
  const noteIds = [...notes.keys()]
  const cards = new Map<string, CardRow>()
  for (const list of await tables.whereMany('cards', 'noteId', noteIds)) {
    for (const card of list) cards.set(card.id, card)
  }
  const written = await tables.getMany('cards', [...cardIds])
  for (const card of written) if (card) cards.set(card.id, card)
  const missing = [...new Set([...cards.values()].map((card) => card.noteId))].filter(
    (noteId) => !notes.has(noteId),
  )
  ;(await tables.getMany('notes', missing)).forEach((note) => note && notes.set(note.id, note))
  const changed: CardRow[] = []
  for (const card of cards.values()) {
    const note = notes.get(card.noteId)
    if (card.deleted || !note || sameTags(card.tags, note.tags)) continue
    changed.push({ ...card, tags: note.tags })
    retagged.add(card.id)
  }
  await tables.putMany('cards', changed)
  return retagged
}

// A function of the rows as they are, never of how or in what order they arrived, so every
// device computes the same.
export async function derive(changes: readonly RowChange[], tables: WriteTables, run?: WriteRun) {
  const synced = changes.filter((change) => isSynced(change.table))
  if (synced.length === 0) return
  const retagged = await copyNoteTags(synced, tables)
  await deriveSchedules(synced, tables, retagged, run)
}

export async function rebuildDerived(
  tables: WriteTables,
  progress: (progress: RebuildProgress) => void = () => {},
) {
  const notes = new Map((await tables.all('notes')).map((note) => [note.id, note]))
  const retagged: CardRow[] = []
  for (const card of await tables.all('cards')) {
    const note = notes.get(card.noteId)
    if (!card.deleted && note && !sameTags(card.tags, note.tags)) {
      retagged.push({ ...card, tags: note.tags })
    }
  }
  await tables.putMany('cards', retagged)
  await rebuildSchedules(tables, progress)
}
