import type { CardRow, StudyView } from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { loadStudyView } from '../review/load.ts'
import { entityId, requireCards, requireKnownCards } from './lookup.ts'
import { cardContents } from './render.ts'
import { searchCards, searchQuery, searchSort, sortCards, type SortKey } from './search.ts'

/**
 * What a bulk command acts on: cards named by id, or those a search finds. One or the other.
 * Proposed by the AI or an MCP client, a query becomes the cards it finds then (`freezeCards`).
 */
export const cardSelection = {
  cardIds: z.array(entityId).min(1).optional(),
  query: searchQuery
    .optional()
    .describe(
      `Instead of cardIds: the cards this search finds. Proposed, it's resolved at once to the cards it finds then: the user accepts exactly those. ${searchQuery.description}`,
    ),
  first: firstOf('cards'),
}

/** "The first N" of a query's matches, in an order: the new-card order (position) unless given. */
export function firstOf(unit: 'cards' | 'notes') {
  return z
    .object({
      count: z.number().int().min(1),
      sort: searchSort.optional(),
    })
    .optional()
    .describe(
      `With query: only the first count ${unit} it finds, in sort's order (by default position: the new-card order, an import's order); e.g. { count: 2000 } for a deck's first 2,000 ${unit}. Resolved when proposed, as the query is.`,
    )
}

/** The refinement every selecting schema takes: cards named, or a query, not both. */
export const oneSelection = [
  (p: { cardIds?: unknown; query?: unknown; first?: unknown }) =>
    (p.cardIds === undefined) !== (p.query === undefined) &&
    (p.first === undefined || p.query !== undefined),
  {
    message:
      'Name the cards (cardIds) or search for them (query): one of the two (first goes with query)',
  },
] as const

export interface Selection {
  cardIds?: readonly string[] | undefined
  query?: string | undefined
  first?: { count: number; sort?: SortKey | readonly SortKey[] | undefined } | undefined
}

/** Matches in `first`'s order (position by default), for its first count to be taken. */
export async function inFirstOrder(
  ctx: CommandContext,
  view: StudyView,
  cards: readonly CardRow[],
  sort: SortKey | readonly SortKey[] | undefined,
): Promise<CardRow[]> {
  return sortCards(
    view,
    cardContents(ctx.store, view.decks),
    cards,
    [sort ?? { by: 'position' }].flat(),
    {
      tieBreak: (a, b) => (a.id < b.id ? -1 : 1),
    },
  )
}

/** The library's cards and schedules, read in the command's transaction, as a search reads them. */
export async function selectionView(ctx: CommandContext): Promise<StudyView> {
  return loadStudyView(ctx.store, ctx.settings, ctx.clock.now(), ctx.clock.timeZone, {
    allCards: true,
  })
}

/**
 * The cards a selection names: by id (each must exist; deleted ones too when `known`, for a fact
 * about a card), or the live cards its query finds, oldest first.
 */
export async function selectedCards(
  ctx: CommandContext,
  { cardIds, query, first }: Selection,
  options: { known?: boolean; view?: StudyView } = {},
): Promise<CardRow[]> {
  if (cardIds) {
    return options.known ? requireKnownCards(ctx.store, cardIds) : requireCards(ctx.store, cardIds)
  }
  const view = options.view ?? (await selectionView(ctx))
  const found = await searchCards(ctx.store, view, cardContents(ctx.store, view.decks), query ?? '')
  if (!first) return found.toReversed()
  return (await inFirstOrder(ctx, view, found, first.sort)).slice(0, first.count)
}

/**
 * A query's cards for a proposal: at least one. How many it can take is the proposal's size
 * (`MAX_PROPOSAL_BYTES`), not a count.
 */
export function proposable(cards: readonly CardRow[], query: string): void {
  if (cards.length === 0) throw new CommandError('failed', `No cards match ${query}`)
}

/** "1 card", "6,623 cards": a count as replies to the AI say it. */
export const countOf = (n: number, one: string, other = `${one}s`) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : other}`

/**
 * `freeze` for a command that selects cards: a query becomes the ids of the cards it finds now,
 * so the proposal holds exactly the cards the user sees.
 */
export async function freezeCards<P extends Selection>(
  params: P,
  ctx: CommandContext,
): Promise<{ params: Omit<P, 'query' | 'first'> & { cardIds: string[] }; summary?: string }> {
  const { query, first, ...rest } = params
  if (query === undefined) return { params: { ...rest, cardIds: [...(params.cardIds ?? [])] } }
  const cards = await selectedCards(ctx, { query, first })
  proposable(cards, query)
  return {
    params: { ...rest, cardIds: cards.map((card) => card.id) },
    summary: `The query matched ${countOf(cards.length, 'card')}${first ? ` (its first ${countOf(first.count, 'card')})` : ''}.`,
  }
}
