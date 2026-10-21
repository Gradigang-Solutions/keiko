import {
  builtInNoteTypes,
  isStatusTag,
  normalizeTopicPath,
  withoutDeckCycles,
  type NoteRow,
  type NoteType,
  type NoteTypeRow,
  type NoteTypeSnapshot,
  type CardRow,
  type DeckRow,
  type HighlightRow,
  type ReadTables,
  type Row,
  topicIndex,
  type Topic,
  type TopicIndex,
  type TopicRow,
} from '@keiko/core'
import { z } from 'zod'
import { CommandError } from '../errors.ts'

export const entityId = z.string().min(1)

// A UUID, so callers on different devices never collide; a retry reuses it.
export const newId = z.uuid()

export const topicPath = z.string().transform((value, ctx) => {
  const path = normalizeTopicPath(value)
  if (path === null) {
    ctx.addIssue({ code: 'custom', message: `"${value}" is not a valid topic path` })
    return z.NEVER
  }
  return path
})

export const newTopicPath = topicPath.refine((path) => !isStatusTag(path), {
  message: "Anki's status tags (leech, marked) are tags, not topics",
})

export async function liveCards(store: ReadTables): Promise<CardRow[]> {
  return (await store.all('cards')).filter((card) => !card.deleted)
}

export async function liveNotes(store: ReadTables): Promise<NoteRow[]> {
  return (await store.all('notes')).filter((note) => !note.deleted)
}

export async function liveDecks(store: ReadTables): Promise<DeckRow[]> {
  return withoutDeckCycles((await store.all('decks')).filter((deck) => !deck.deleted))
}

// Every reader of topics goes through it.
export async function topicsIndex(store: ReadTables): Promise<TopicIndex> {
  const tags = new Set<string>()
  for (const counts of await store.all('deckCounts')) for (const tag in counts.tags) tags.add(tag)
  const materials = (await store.all('materials')).flatMap((m) => (m.deleted ? [] : [m.topicId]))
  return topicIndex(tags, await store.all('topics'), materials)
}

export async function liveTopics(store: ReadTables): Promise<Topic[]> {
  return (await topicsIndex(store)).topics
}

export async function unusedTopics(
  store: ReadTables,
  candidates: readonly TopicRow[],
): Promise<TopicRow[]> {
  const { byId } = await topicsIndex(store)
  const seen = new Set<string>()
  return candidates.filter((row) => {
    if (row.deleted || seen.has(row.id)) return false
    seen.add(row.id)
    const topic = byId.get(row.id)
    return topic !== undefined && !topic.exists
  })
}

// Given a note's id (the AI drops the slot), names that note's cards so the caller can ask again.
export async function noCard(store: ReadTables, id: string): Promise<CommandError> {
  const cards = (await store.where('cards', 'noteId', id)).filter((card) => !card.deleted)
  const hint = cards.length
    ? `: ${id} is a note, its cards are ${cards.map((card) => card.id).join(', ')}`
    : ''
  return new CommandError('notFound', `No card ${id}${hint}`)
}

export async function requireCard(store: ReadTables, id: string): Promise<CardRow> {
  const card = await store.get('cards', id)
  if (!card || card.deleted) throw await noCard(store, id)
  return card
}

// Already deleted: null, so two devices deleting it agree. Never existed: an error.
export async function unlessDeleted<
  T extends 'notes' | 'cards' | 'decks' | 'topics' | 'materials' | 'highlights',
>(store: ReadTables, table: T, id: string): Promise<Row<T> | null> {
  const row = await store.get(table, id)
  if (!row) throw new CommandError('notFound', `No ${table.slice(0, -1)} ${id}`)
  return row.deleted ? null : row
}

export async function requireCards(store: ReadTables, ids: readonly string[]): Promise<CardRow[]> {
  return Promise.all([...new Set(ids)].map((id) => requireCard(store, id)))
}

// Deleted ones included: a deleted card keeps its history, so what was done elsewhere counts.
export async function requireKnownCard(store: ReadTables, cardId: string): Promise<CardRow> {
  const card = await store.get('cards', cardId)
  if (!card) throw await noCard(store, cardId)
  return card
}

export async function requireKnownCards(
  store: ReadTables,
  ids: readonly string[],
): Promise<CardRow[]> {
  return Promise.all([...new Set(ids)].map((id) => requireKnownCard(store, id)))
}

const builtIns = new Map(builtInNoteTypes.map((type) => [type.id, type]))

export async function noteTypeOf(store: ReadTables, id: string): Promise<NoteType | undefined> {
  const builtIn = builtIns.get(id)
  if (builtIn) return builtIn
  const row = await store.get('noteTypes', id)
  return row && !row.deleted
    ? { ...noteTypeSnapshotOf(row), id: row.id, builtIn: false }
    : undefined
}

export async function requireNoteType(store: ReadTables, id: string): Promise<NoteType> {
  const type = await noteTypeOf(store, id)
  if (!type) throw new CommandError('notFound', `No note type ${id}`)
  return type
}

export async function allNoteTypes(store: ReadTables): Promise<NoteType[]> {
  const rows = (await store.all('noteTypes')).filter((row) => !row.deleted)
  return [
    ...builtInNoteTypes,
    ...rows.map((row) => ({ ...noteTypeSnapshotOf(row), id: row.id, builtIn: false })),
  ]
}

export async function requireNote(store: ReadTables, id: string): Promise<NoteRow> {
  const note = await store.get('notes', id)
  if (!note || note.deleted) throw new CommandError('notFound', `No note ${id}`)
  return note
}

export async function requireNotes(store: ReadTables, ids: readonly string[]): Promise<NoteRow[]> {
  return Promise.all([...new Set(ids)].map((id) => requireNote(store, id)))
}

export async function cardsOfNote(store: ReadTables, noteId: string): Promise<CardRow[]> {
  return (await store.where('cards', 'noteId', noteId)).filter((card) => !card.deleted)
}

export async function requireDeck(store: ReadTables, id: string): Promise<DeckRow> {
  const deck = await store.get('decks', id)
  if (!deck || deck.deleted) throw new CommandError('notFound', `No deck ${id}`)
  return deck
}

const named = (topic: Topic | undefined): topic is Topic =>
  topic !== undefined && (topic.exists || topic.live)

// Includes one made with nothing in it yet, so its page opens; not a deleted one no note carries.
export async function requireTopic(store: ReadTables, id: string): Promise<Topic> {
  const topic = (await topicsIndex(store)).byId.get(id)
  if (!named(topic)) throw new CommandError('notFound', `No topic ${id}`)
  return topic
}

export async function topicAt(store: ReadTables, path: string): Promise<Topic | undefined> {
  const index = await topicsIndex(store)
  const [row] = await store.where('topics', 'path', path)
  const topic = index.byPath.get(path) ?? (row ? index.byId.get(row.id) : undefined)
  return named(topic) ? topic : undefined
}

export function noteTypeSnapshotOf(type: NoteTypeRow | NoteType): NoteTypeSnapshot {
  const { name, kind, fields, templates, css, colors, autoplay, createdAt } = type
  return {
    name,
    kind,
    fields,
    templates,
    css,
    ...(colors === undefined ? {} : { colors }),
    ...(autoplay === undefined ? {} : { autoplay }),
    createdAt,
  }
}

// Each once, should parents loop.
export function deckSubtree(decks: readonly DeckRow[], rootId: string): DeckRow[] {
  const result: DeckRow[] = []
  const visited = new Set<string>()
  const visit = (id: string) => {
    const deck = decks.find((d) => d.id === id)
    if (!deck || visited.has(id)) return
    visited.add(id)
    result.push(deck)
    for (const child of decks.filter((d) => d.parentId === id)) visit(child.id)
  }
  visit(rootId)
  return result
}

export const highlightSource = (highlightId: string) => `highlight:${highlightId}`

// From the notes as they are now; `cardIds` covers notes made before notes named their highlight.
export async function highlightCards(
  store: ReadTables,
  highlights: readonly HighlightRow[],
): Promise<Map<string, string[]>> {
  const made = await store.whereMany(
    'notes',
    'source',
    highlights.map((highlight) => highlightSource(highlight.id)),
  )
  const listed = await store.getMany('cards', [
    ...new Set(highlights.flatMap((highlight) => highlight.cardIds)),
  ])
  const noteOfCard = new Map(listed.flatMap((card) => (card ? [[card.id, card.noteId]] : [])))
  const noteIds = highlights.map(
    (highlight, i) =>
      new Set([
        ...made[i]!.map((note) => note.id),
        ...highlight.cardIds.flatMap((cardId) => noteOfCard.get(cardId) ?? []),
      ]),
  )
  const all = [...new Set(noteIds.flatMap((ids) => [...ids]))]
  const notes = await store.getMany('notes', all)
  const cards = await store.whereMany('cards', 'noteId', all)
  const madeOf = new Map(
    all.map((noteId, i) => [
      noteId,
      notes[i] && !notes[i].deleted
        ? cards[i]!.filter((card) => !card.deleted).map((card) => card.id)
        : [],
    ]),
  )
  return new Map(
    highlights.map((highlight, i) => [
      highlight.id,
      [...noteIds[i]!].flatMap((noteId) => madeOf.get(noteId) ?? []).toSorted(),
    ]),
  )
}

export function deckPath(decks: ReadonlyMap<string, DeckRow>, id: string): string {
  const names: string[] = []
  const visited = new Set<string>()
  let deck = decks.get(id)
  // Parents that loop (decks not read through `liveDecks`) end the path where it comes round.
  while (deck && !visited.has(deck.id)) {
    visited.add(deck.id)
    names.unshift(deck.name)
    deck = deck.parentId ? decks.get(deck.parentId) : undefined
  }
  return names.join('::')
}
