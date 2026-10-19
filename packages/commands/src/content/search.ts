import {
  dueKind,
  matchesSearch,
  parseSearch,
  SearchSyntaxError,
  type CardRow,
  type CardStatus,
  type SearchTerm,
  type ReadTables,
  type StudyView,
} from '@keiko/core'
import { CommandError } from '../errors.ts'
import { allNoteTypes, deckPath } from './lookup.ts'

function statusesOf(view: StudyView, card: CardRow): Set<CardStatus> {
  const state = view.states.get(card.id)?.state ?? 'new'
  const statuses = new Set<CardStatus>([state === 'relearning' ? 'learning' : state])
  const kind = dueKind(view, card)
  if (kind === 'review' || kind === 'learning') statuses.add('due')
  if (card.suspended) statuses.add('suspended')
  if (card.buriedUntil !== null && card.buriedUntil > view.now) statuses.add('buried')
  if (card.flag !== null) statuses.add('flagged')
  return statuses
}

function parse(query: string, fields: ReadonlySet<string>): SearchTerm[] {
  try {
    return parseSearch(query, { fields })
  } catch (error) {
    if (error instanceof SearchSyntaxError) throw new CommandError('invalidParams', error.message)
    throw error
  }
}

/** Each note's note type name, by note id: what `note:` terms match. */
async function noteTypeNames(store: ReadTables): Promise<Map<string, string>> {
  const names = new Map((await allNoteTypes(store)).map((type) => [type.id, type.name]))
  const byNote = new Map<string, string>()
  for (const note of await store.all('notes')) {
    byNote.set(note.id, names.get(note.noteTypeId) ?? '')
  }
  return byNote
}

/** The field names of the library's note types, lowercased: what `name:value` can search. */
async function fieldNames(store: ReadTables): Promise<Set<string>> {
  const names = new Set<string>()
  for (const type of await allNoteTypes(store)) {
    for (const field of type.fields) names.add(field.name.toLowerCase())
  }
  return names
}

const noFields: ReadonlyMap<string, string> = new Map()

/**
 * The view's cards that a Browse query finds, newest first. `contents` gives a card's note text,
 * read only when the query searches text, and its fields, only for a field term; notes' types
 * are read only for a `note:` term.
 */
export async function searchCards(
  store: ReadTables,
  view: StudyView,
  contents: {
    textOf: (card: CardRow) => Promise<string>
    fieldsOf: (card: CardRow) => Promise<ReadonlyMap<string, string>>
  },
  query: string,
): Promise<CardRow[]> {
  // Only a `name:` that isn't a known key can be a field: the note types are read for those.
  const named = /(?:^|\s)-?[\p{L}\p{N}_-]+:/u.test(query)
  const terms = parse(query, named ? await fieldNames(store) : new Set())
  const needsText = terms.some((term) => term.field === 'text')
  const needsFields = terms.some((term) => term.field === 'field')
  const noteTypes = terms.some((term) => term.field === 'note') ? await noteTypeNames(store) : null
  const matches: CardRow[] = []
  for (const card of view.cards) {
    const searchable = {
      id: card.id,
      text: needsText ? await contents.textOf(card) : '',
      tags: card.tags,
      deckPath: deckPath(view.decks, card.deckId),
      noteType: noteTypes?.get(card.noteId) ?? '',
      fields: needsFields ? await contents.fieldsOf(card) : noFields,
      statuses: statusesOf(view, card),
    }
    if (matchesSearch(searchable, terms)) matches.push(card)
  }
  return matches.toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}
