import {
  normalizeTopicPath,
  type CardRow,
  type CardSnapshot,
  type DeckRow,
  type DeckSnapshot,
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

export async function liveCards(store: ReadTables): Promise<CardRow[]> {
  return (await store.all('cards')).filter((card) => !card.deleted)
}

export async function liveDecks(store: ReadTables): Promise<DeckRow[]> {
  return (await store.all('decks')).filter((deck) => !deck.deleted)
}

export async function liveTopics(store: ReadTables): Promise<TopicRow[]> {
  return (await store.all('topics')).filter((topic) => !topic.deleted)
}

export async function requireCard(store: ReadTables, id: string): Promise<CardRow> {
  const card = await store.get('cards', id)
  if (!card || card.deleted) throw new CommandError('notFound', `No card ${id}`)
  return card
}

/**
 * For deletes: the row if it's live, null if it's already deleted (deleting again changes
 * nothing, so two devices deleting the same thing agree), and an error if it never existed.
 */
export async function unlessDeleted<
  T extends 'cards' | 'decks' | 'topics' | 'materials' | 'highlights',
>(store: ReadTables, table: T, id: string): Promise<Row<T> | null> {
  const row = await store.get(table, id)
  if (!row) throw new CommandError('notFound', `No ${table.slice(0, -1)} ${id}`)
  return row.deleted ? null : row
}

export async function requireCards(store: ReadTables, ids: readonly string[]): Promise<CardRow[]> {
  return Promise.all([...new Set(ids)].map((id) => requireCard(store, id)))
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
  return (await store.where('topics', 'path', path)).find((topic) => !topic.deleted)
}

export function cardSnapshotOf({
  id: _id,
  deleted: _deleted,
  createdHlc: _createdHlc,
  ...card
}: CardRow): CardSnapshot {
  return card
}

export function deckSnapshotOf({ id: _id, deleted: _deleted, ...deck }: DeckRow): DeckSnapshot {
  return deck
}

export function topicSnapshotOf({ id: _id, deleted: _deleted, ...topic }: TopicRow): TopicSnapshot {
  return topic
}

/** The deck and all its subdecks, parents before children. */
export function deckSubtree(decks: readonly DeckRow[], rootId: string): DeckRow[] {
  const result: DeckRow[] = []
  const visit = (id: string) => {
    const deck = decks.find((d) => d.id === id)
    if (!deck) return
    result.push(deck)
    for (const child of decks.filter((d) => d.parentId === id)) visit(child.id)
  }
  visit(rootId)
  return result
}

/** `Parent::Child` path of a deck, built from deck names. */
export function deckPath(decks: ReadonlyMap<string, DeckRow>, id: string): string {
  const names: string[] = []
  let deck = decks.get(id)
  while (deck) {
    names.unshift(deck.name)
    deck = deck.parentId ? decks.get(deck.parentId) : undefined
  }
  return names.join('::')
}
