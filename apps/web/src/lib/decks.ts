import { learningStep } from '@keiko/core'

/** A deck tree as a list, parents before their subdecks. */
export const flatDecks = <D extends { children: readonly D[] }>(nodes: readonly D[]): D[] =>
  nodes.flatMap((deck) => [deck, ...flatDecks(deck.children)])

/** A deck of `deck.list`, with its subdecks. */
export type { DeckNode } from '@keiko/commands'

/** A list of steps typed as `1m 10m 1d`; null when one isn't a step. */
export const parseSteps = (text: string): string[] | null => {
  const steps = text
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
  return steps.length > 0 && steps.every((step) => learningStep.safeParse(step).success)
    ? steps
    : null
}
