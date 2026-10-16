import { topicLineage } from '../domain/topics.ts'
import { parseHlc } from '../hlc.ts'
import type { RebuildProgress, WriteRun } from '../store.ts'
import {
  isSynced,
  type CardRow,
  type NoteRow,
  type Row,
  type RowChange,
  type TopicRow,
  type WriteTables,
} from '../tables.ts'
import { deriveSchedules, rebuildSchedules } from './schedules.ts'

export { BUCKET_MS } from './buckets.ts'

/**
 * What `derive` computes. Bump it when it computes something different from the same rows (the
 * scheduler's code, ts-fsrs included): devices then compute the derived tables again
 * (`Store.rebuildDerived`).
 */
export const DERIVED_VERSION = 1

const sameTags = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((tag, i) => tag === b[i])

/**
 * A card keeps a copy of its note's tags (topic reads and stats read cards alone): a live card
 * written, or whose note's tags changed, takes them. A deleted card keeps the tags it had, so its
 * reviews still count where they did. Returns the cards whose tags it changed.
 */
async function copyNoteTags(changes: readonly RowChange[], tables: WriteTables) {
  const retagged = new Set<string>()
  const notes = new Map<string, NoteRow>()
  const cardIds = new Set<string>()
  for (const change of changes) {
    if (change.table === 'notes') {
      const note = change.after as NoteRow | null
      const before = change.before as NoteRow | null
      if (note && !(before && sameTags(before.tags, note.tags))) notes.set(note.id, note)
    } else if (change.table === 'cards' && change.after) cardIds.add(change.id)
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

/**
 * When a topic last changed (`updatedAt`): its own changes, its notes' (a note tagged `a::b`
 * counts toward `a` too) and its material's, each at its write's time. It never goes back: a
 * topic row coming in with an older time keeps the later one here, so every device ends with the
 * latest of all it has seen.
 */
async function topicTimes(changes: readonly RowChange[], tables: WriteTables) {
  const latest = (map: Map<string, number>, key: string | undefined, at: number) => {
    if (key !== undefined) map.set(key, Math.max(map.get(key) ?? -Infinity, at))
  }
  const byPath = new Map<string, number>()
  const byId = new Map<string, number>()
  for (const change of changes) {
    if (change.table === 'topics') {
      const before = change.before as TopicRow | null
      const after = change.after as TopicRow | null
      if (before && after && after.updatedAt < before.updatedAt) {
        await tables.put('topics', { ...after, updatedAt: before.updatedAt })
      }
      continue
    }
    if (!change.hlc) continue
    const at = parseHlc(change.hlc).ms
    if (change.table === 'notes') {
      const before = change.before as Row<'notes'> | null
      const after = change.after as Row<'notes'> | null
      for (const tag of [...(before?.tags ?? []), ...(after?.tags ?? [])]) {
        for (const path of topicLineage(tag)) latest(byPath, path, at)
      }
    } else if (change.table === 'materials') {
      latest(byId, (change.before as Row<'materials'> | null)?.topicId, at)
      latest(byId, (change.after as Row<'materials'> | null)?.topicId, at)
    }
  }
  if (byPath.size === 0 && byId.size === 0) return
  const touched = new Map<string, TopicRow>()
  const touch = (topic: TopicRow | undefined, at: number) => {
    if (!topic) return
    const current = touched.get(topic.id) ?? topic
    if (current.updatedAt < at) touched.set(topic.id, { ...current, updatedAt: at })
  }
  const paths = [...byPath.keys()]
  ;(await tables.whereMany('topics', 'path', paths)).forEach((found, i) => {
    for (const topic of found) touch(topic, byPath.get(paths[i]!)!)
  })
  const ids = [...byId.keys()]
  ;(await tables.getMany('topics', ids)).forEach((topic, i) => touch(topic, byId.get(ids[i]!)!))
  await tables.putMany('topics', [...touched.values()])
}

/**
 * Brings the derived tables (and the derived fields of synced rows: a card's copy of its note's
 * tags, a topic's `updatedAt`) in step with these changes to rows, in the same transaction. The
 * same code runs for a command's writes and for rows a sync brings, in any order: the result
 * depends only on the rows, so every device computes the same, and `rebuildDerived` too.
 * Writes to synced rows here are derived: they don't count as this device's changes.
 */
export async function derive(changes: readonly RowChange[], tables: WriteTables, run?: WriteRun) {
  const synced = changes.filter((change) => isSynced(change.table))
  if (synced.length === 0) return
  await topicTimes(synced, tables)
  const retagged = await copyNoteTags(synced, tables)
  await deriveSchedules(synced, tables, retagged, run)
}

/**
 * Computes the derived tables from the synced ones, from empty: after an app update changed
 * `DERIVED_VERSION`. Cards take their note's tags again; topics keep their `updatedAt`.
 */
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
