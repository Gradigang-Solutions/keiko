import { newPositions, type CardRow, type StudyView } from '@keiko/core'
import { z } from 'zod'
import type { CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { loadStudyView } from '../review/load.ts'
import { entityId, requireCards, requireKnownCards } from './lookup.ts'
import { cardContents } from './render.ts'
import { searchCards, searchQuery, searchSort, sortCards, type SortKey } from './search.ts'

// Proposed by the AI or MCP, a query becomes the cards it finds then (`freezeCards`).
export const cardSelection = {
  cardIds: z.array(entityId).min(1).optional(),
  query: searchQuery
    .optional()
    .describe(
      `Instead of cardIds: the cards this search finds. Proposed, it's resolved at once to the cards it finds then: the user accepts exactly those. ${searchQuery.description}`,
    ),
  first: firstOf('cards'),
}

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

// Includes the one just past the cut, so the boundary is checked without a search.
export async function firstSpan(
  ctx: CommandContext,
  view: StudyView,
  ordered: readonly CardRow[],
  count: number,
): Promise<string> {
  const contents = cardContents(ctx.store, view.decks, ctx.renderer)
  const positions = newPositions(view.cards)
  const label = async (card: CardRow | undefined) => {
    if (!card) return null
    const first = [...(await contents.fieldsOf(card)).values()][0]?.trim() ?? ''
    return `"${first.length > 40 ? `${first.slice(0, 40)}…` : first}" (position ${positions.get(card.id) ?? '?'})`
  }
  const taken = ordered.slice(0, count)
  const [from, to, next] = await Promise.all([
    label(taken[0]),
    label(taken.at(-1)),
    label(ordered[count]),
  ])
  if (!from) return ''
  return ` From ${from} to ${to}${next ? `; the next is ${next}` : ''}.`
}

export async function inFirstOrder(
  ctx: CommandContext,
  view: StudyView,
  cards: readonly CardRow[],
  sort: SortKey | readonly SortKey[] | undefined,
): Promise<CardRow[]> {
  return sortCards(
    view,
    cardContents(ctx.store, view.decks, ctx.renderer),
    cards,
    [sort ?? { by: 'position' }].flat(),
    {
      tieBreak: (a, b) => (a.id < b.id ? -1 : 1),
    },
  )
}

export async function selectionView(ctx: CommandContext): Promise<StudyView> {
  return loadStudyView(ctx.store, ctx.settings, ctx.clock.now(), ctx.clock.timeZone, {
    allCards: true,
  })
}

// `known` admits deleted cards, for a fact about a card.
export async function selectedCards(
  ctx: CommandContext,
  { cardIds, query, first }: Selection,
  options: { known?: boolean; view?: StudyView } = {},
): Promise<CardRow[]> {
  if (cardIds) {
    return options.known ? requireKnownCards(ctx.store, cardIds) : requireCards(ctx.store, cardIds)
  }
  const view = options.view ?? (await selectionView(ctx))
  const found = await searchCards(
    ctx.store,
    view,
    cardContents(ctx.store, view.decks, ctx.renderer),
    query ?? '',
  )
  if (!first) return found.toReversed()
  return (await inFirstOrder(ctx, view, found, first.sort)).slice(0, first.count)
}

async function cardsSpan(
  ctx: CommandContext,
  query: string,
  first: NonNullable<Selection['first']>,
) {
  const view = await selectionView(ctx)
  const found = await searchCards(
    ctx.store,
    view,
    cardContents(ctx.store, view.decks, ctx.renderer),
    query,
  )
  return firstSpan(ctx, view, await inFirstOrder(ctx, view, found, first.sort), first.count)
}

// Limited by the proposal's size (`MAX_PROPOSAL_BYTES`), not a count.
export function proposable(cards: readonly CardRow[], query: string): void {
  if (cards.length === 0) throw new CommandError('failed', `No cards match ${query}`)
}

export const countOf = (n: number, one: string, other = `${one}s`) =>
  `${n.toLocaleString('en')} ${n === 1 ? one : other}`

// A query becomes the ids it finds now, so the proposal holds exactly the cards the user sees.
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
    summary: `The query matched ${countOf(cards.length, 'card')}${first ? ` (its first ${countOf(first.count, 'card')})` : ''}.${first ? await cardsSpan(ctx, query, first) : ''}`,
  }
}
