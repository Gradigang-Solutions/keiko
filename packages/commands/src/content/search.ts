import {
  dueKind,
  matchesSearch,
  parseSearch,
  SearchSyntaxError,
  type CardRow,
  type CardStatus,
  type SearchTerm,
  type StudyView,
} from '@keiko/core'
import { CommandError } from '../errors.ts'
import { deckPath } from './lookup.ts'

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

/**
 * The view's cards that a Browse query finds, newest first. `textOf` gives a card's note text,
 * read only when the query searches text.
 */
export async function searchCards(
  view: StudyView,
  textOf: (card: CardRow) => Promise<string>,
  query: string,
): Promise<CardRow[]> {
  const terms = parse(query)
  const needsText = terms.some((term) => term.field === 'text')
  const matches: CardRow[] = []
  for (const card of view.cards) {
    const searchable = {
      text: needsText ? await textOf(card) : '',
      tags: card.tags,
      deckPath: deckPath(view.decks, card.deckId),
      statuses: statusesOf(view, card),
    }
    if (matchesSearch(searchable, terms)) matches.push(card)
  }
  return matches.toSorted((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : 1))
}
