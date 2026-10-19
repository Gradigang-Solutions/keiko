import type { CardRow, StudyView } from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { loadStudyView } from '../review/load.ts'
import { entityId, requireCards, requireKnownCards } from './lookup.ts'
import { cardContents } from './render.ts'
import { searchCards, searchQuery } from './search.ts'

/**
 * The most cards one proposed change takes by query: each is stored in the proposal, with the
 * rows its dry run writes, and the proposal syncs whole.
 */
export const MAX_PROPOSED_CARDS = 10_000

/**
 * What a bulk command acts on: cards named by id, or those a search finds. One or the other.
 * Proposed by the AI or an MCP client, a query becomes the cards it finds then (`freezeCards`).
 */
export const cardSelection = {
  cardIds: z.array(entityId).min(1).optional(),
  query: searchQuery
    .optional()
    .describe(
      "Instead of cardIds: the cards this search finds (Browse's syntax, as card_search takes it). Proposed, it's resolved at once to the cards it finds then: the user accepts exactly those.",
    ),
}

/** The refinement every selecting schema takes: cards named, or a query, not both. */
export const oneSelection = [
  (p: { cardIds?: unknown; query?: unknown }) =>
    (p.cardIds === undefined) !== (p.query === undefined),
  { message: 'Name the cards (cardIds) or search for them (query): one of the two' },
] as const

export interface Selection {
  cardIds?: readonly string[] | undefined
  query?: string | undefined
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
  { cardIds, query }: Selection,
  options: { known?: boolean; view?: StudyView } = {},
): Promise<CardRow[]> {
  if (cardIds) {
    return options.known ? requireKnownCards(ctx.store, cardIds) : requireCards(ctx.store, cardIds)
  }
  const view = options.view ?? (await selectionView(ctx))
  const found = await searchCards(ctx.store, view, cardContents(ctx.store, view.decks), query ?? '')
  return found.toReversed()
}

/** A query's cards for a proposal: at least one, at most `MAX_PROPOSED_CARDS`. */
export function proposable(cards: readonly CardRow[], query: string): void {
  if (cards.length === 0) throw new CommandError('failed', `No cards match ${query}`)
  if (cards.length > MAX_PROPOSED_CARDS) {
    throw new CommandError(
      'failed',
      `${cards.length} cards match ${query}: a change takes at most ${MAX_PROPOSED_CARDS}. Narrow the query, or split the change.`,
    )
  }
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
): Promise<{ params: Omit<P, 'query'> & { cardIds: string[] }; summary?: string }> {
  const { query, ...rest } = params
  if (query === undefined) return { params: { ...rest, cardIds: [...(params.cardIds ?? [])] } }
  const cards = await selectedCards(ctx, { query })
  proposable(cards, query)
  return {
    params: { ...rest, cardIds: cards.map((card) => card.id) },
    summary: `The query matched ${countOf(cards.length, 'card')}.`,
  }
}
