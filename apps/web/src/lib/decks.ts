/** A deck tree as a list, parents before their subdecks. */
export const flatDecks = <D extends { children: readonly D[] }>(nodes: readonly D[]): D[] =>
  nodes.flatMap((deck) => [deck, ...flatDecks(deck.children)])

/** A deck of `deck.list`, with its subdecks. */
export type { DeckNode } from '@keiko/commands'

