export const flatDecks = <D extends { children: readonly D[] }>(nodes: readonly D[]): D[] =>
  nodes.flatMap((deck) => [deck, ...flatDecks(deck.children)])

export type { DeckNode } from '@keiko/commands'
