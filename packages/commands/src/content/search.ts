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

function parse(query: string): SearchTerm[] {
  try {
    return parseSearch(query)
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

/**
 * The view's cards that a Browse query finds, newest first. `textOf` gives a card's note text,
 * read only when the query searches text; notes' types are read only for a `note:` term.
 */
export async function searchCards(
  store: ReadTables,
  view: StudyView,
  textOf: (card: CardRow) => Promise<string>,
  query: string,
): Promise<CardRow[]> {
  const terms = parse(query)
  const needsText = terms.some((term) => term.field === 'text')
  const noteTypes = terms.some((term) => term.field === 'note') ? await noteTypeNames(store) : null
  const matches: CardRow[] = []
  for (const card of view.cards) {
    const searchable = {
      id: card.id,
      text: needsText ? await textOf(card) : '',
      tags: card.tags,
      deckPath: deckPath(view.decks, card.deckId),
      noteType: noteTypes?.get(card.noteId) ?? '',
      statuses: statusesOf(view, card),
    }
    if (matchesSearch(searchable, terms)) matches.push(card)
  }
  return matches.toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}
