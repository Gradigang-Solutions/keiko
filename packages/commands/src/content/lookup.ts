import {
  builtInNoteTypes,
  isStatusTag,
  normalizeTopicPath,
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
  topicIndex,
  type Topic,
  type TopicIndex,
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

/**
 * The topics, derived from the current rows (`topicIndex`): the tags of live notes (as their live
 * cards' counts hold them, `deckCounts`), the topic rows and the live material. Every reader of
 * topics goes through it.
 */
export async function topicsIndex(store: ReadTables): Promise<TopicIndex> {
  const tags = new Set<string>()
  for (const counts of await store.all('deckCounts')) for (const tag in counts.tags) tags.add(tag)
  const materials = (await store.all('materials')).flatMap((m) => (m.deleted ? [] : [m.topicId]))
  return topicIndex(tags, await store.all('topics'), materials)
}

/** Every topic, by path (`topicsIndex`). */
export async function liveTopics(store: ReadTables): Promise<Topic[]> {
  return (await topicsIndex(store)).topics
}

/**
 * The live rows of `candidates` that make no topic (`Topic.exists`): made with nothing in them, or
 * left so by the notes untagged since. Nothing shows them; removing them tidies the rows.
 */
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

/** Whether a topic can be named by id: one that exists, or one made with nothing in it yet. */
const named = (topic: Topic | undefined): topic is Topic =>
  topic !== undefined && (topic.exists || topic.live)

/**
 * The topic an id names (any of its rows' ids): one that exists, or one made with nothing in it
 * yet (`topic.create` with a path alone), so its page opens and its details and material can be
 * added. Not a deleted one no note carries.
 */
export async function requireTopic(store: ReadTables, id: string): Promise<Topic> {
  const topic = (await topicsIndex(store)).byId.get(id)
  if (!named(topic)) throw new CommandError('notFound', `No topic ${id}`)
  return topic
}

/** The topic at a path, as `requireTopic` names one. */
export async function topicAt(store: ReadTables, path: string): Promise<Topic | undefined> {
  const index = await topicsIndex(store)
  const [row] = await store.where('topics', 'path', path)
  const topic = index.byPath.get(path) ?? (row ? index.byId.get(row.id) : undefined)
  return named(topic) ? topic : undefined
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
