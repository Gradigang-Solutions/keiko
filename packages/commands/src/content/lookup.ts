import {
  builtInNoteTypes,
  isStatusTag,
  normalizeTopicPath,
  topicLineage,
  withoutDeckCycles,
  type NoteRow,
  type NoteSnapshot,
  type NoteType,
  type NoteTypeRow,
  type NoteTypeSnapshot,
  type CardRow,
  type CardSnapshot,
  type DeckRow,
  type DeckSnapshot,
  type HighlightRow,
  type ReadTables,
  type Row,
  type TopicRow,
  type TopicSnapshot,
} from '@keiko/core'
import { z } from 'zod'
import { CommandError } from '../errors.ts'

export const entityId = z.string().min(1)

/**
 * An id the caller chooses for something it creates, so a retry (or a later proposal item that
 * refers to it) uses the same one. Must be a UUID: callers on different devices never collide.
 */
export const newId = z.uuid()

/** A topic path param: normalized on the way in (`Biology :: Krebs Cycle` → `biology::krebs-cycle`). */
export const topicPath = z.string().transform((value, ctx) => {
  const path = normalizeTopicPath(value)
  if (path === null) {
    ctx.addIssue({ code: 'custom', message: `"${value}" is not a valid topic path` })
    return z.NEVER
  }
  return path
})

/** A path a topic can take: any topic path but Anki's status tags (`isStatusTag`). */
export const newTopicPath = topicPath.refine((path) => !isStatusTag(path), {
  message: "Anki's status tags (leech, marked) are tags, not topics",
})

export async function liveCards(store: ReadTables): Promise<CardRow[]> {
  return (await store.all('cards')).filter((card) => !card.deleted)
}

export async function liveNotes(store: ReadTables): Promise<NoteRow[]> {
  return (await store.all('notes')).filter((note) => !note.deleted)
}

/** The decks not deleted, a loop of parents broken (`withoutDeckCycles`). */
export async function liveDecks(store: ReadTables): Promise<DeckRow[]> {
  return withoutDeckCycles((await store.all('decks')).filter((deck) => !deck.deleted))
}

/** The topics, without one an earlier version made from an Anki status tag (`isStatusTag`). */
export async function liveTopics(store: ReadTables): Promise<TopicRow[]> {
  return (await store.all('topics')).filter((topic) => !topic.deleted && !isStatusTag(topic.path))
}

/**
 * Those of `candidates` nothing holds any more, deepest first: no note is tagged at or under one,
 * no subtopic stays, no material is in it, and it has nothing of the user's (a title, a
 * description, a summary, a pin).
 */
export async function unusedTopics(
  store: ReadTables,
  candidates: readonly TopicRow[],
): Promise<TopicRow[]> {
  const tagged = new Set(
    (await liveNotes(store)).flatMap((note) => note.tags.flatMap(topicLineage)),
  )
  const held = new Set(
    (await store.all('materials')).flatMap((material) =>
      material.deleted ? [] : material.topicId,
    ),
  )
  // How many topics stay under each path; a topic is removed only once none does.
  const under = new Map<string, number>()
  const count = (path: string, by: number) => {
    for (const above of topicLineage(path).slice(0, -1))
      under.set(above, (under.get(above) ?? 0) + by)
  }
  for (const topic of await liveTopics(store)) count(topic.path, 1)
  const unused: TopicRow[] = []
  const seen = new Set<string>()
  const live = candidates.filter((topic) => !topic.deleted && !isStatusTag(topic.path))
  for (const topic of live.toSorted((a, b) => b.path.length - a.path.length)) {
    if (seen.has(topic.id)) continue
    seen.add(topic.id)
    if (tagged.has(topic.path) || held.has(topic.id) || (under.get(topic.path) ?? 0) > 0) continue
    if (topic.title || topic.description || topic.summary || topic.pinned) continue
    count(topic.path, -1)
    unused.push(topic)
  }
  return unused
}

/**
 * The error for a card id that names no card. A card's id is its note's id and a slot
 * (`<noteId>.t0`): given a note's id instead, it names that note's cards, so a caller that took
 * the slot off (the AI does) can ask again.
 */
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

/**
 * For deletes: the row if it's live, null if it's already deleted (deleting again changes
 * nothing, so two devices deleting the same thing agree), and an error if it never existed.
 */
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

/**
 * A card a fact may be about (a grade, an interaction, a schedule change): any card that exists,
 * deleted ones included (deleting a card keeps its review history, so what was done elsewhere
 * still counts).
 */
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

/** A note type by id: a built-in one, or a live user one. */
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

/** Built-in note types and the live user ones. */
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

/** A note's live cards. */
export async function cardsOfNote(store: ReadTables, noteId: string): Promise<CardRow[]> {
  return (await store.where('cards', 'noteId', noteId)).filter((card) => !card.deleted)
}

export async function requireDeck(store: ReadTables, id: string): Promise<DeckRow> {
  const deck = await store.get('decks', id)
  if (!deck || deck.deleted) throw new CommandError('notFound', `No deck ${id}`)
  return deck
}

export async function requireTopic(store: ReadTables, id: string): Promise<TopicRow> {
  const topic = await store.get('topics', id)
  if (!topic || topic.deleted) throw new CommandError('notFound', `No topic ${id}`)
  return topic
}

export async function topicAt(store: ReadTables, path: string): Promise<TopicRow | undefined> {
  if (isStatusTag(path)) return undefined
  return (await store.where('topics', 'path', path)).find((topic) => !topic.deleted)
}

export function cardSnapshotOf({
  id: _id,
  deleted: _deleted,
  createdHlc: _createdHlc,
  createdPosition: _createdPosition,
  tags: _tags,
  ...card
}: CardRow): CardSnapshot {
  return card
}

export function noteSnapshotOf({ id: _id, deleted: _deleted, ...note }: NoteRow): NoteSnapshot {
  return note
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

export function deckSnapshotOf({ id: _id, deleted: _deleted, ...deck }: DeckRow): DeckSnapshot {
  return deck
}

export function topicSnapshotOf({ id: _id, deleted: _deleted, ...topic }: TopicRow): TopicSnapshot {
  return topic
}

/** The deck and all its subdecks, parents before children (each once, should parents loop). */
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

/** A note's `source` when it was made from a document highlight ("Make card"). */
export const highlightSource = (highlightId: string) => `highlight:${highlightId}`

/**
 * The live cards made from each highlight, by highlight id, worked out from the notes as they are
 * now: the cards of the live notes whose source it is, and of those holding a card its row lists
 * (`cardIds`, kept by notes made before notes named their highlight). A card added to such a note
 * later counts; a deleted one doesn't.
 */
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

/** `Parent::Child` path of a deck, built from deck names. */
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
