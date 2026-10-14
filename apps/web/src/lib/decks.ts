import { learningStep } from '@keiko/core'
import type { DeckColor } from '@keiko/core'

/** A deck tree as a list, parents before their subdecks. */
export const flatDecks = <D extends { children: readonly D[] }>(nodes: readonly D[]): D[] =>
  nodes.flatMap((deck) => [deck, ...flatDecks(deck.children)])

export interface DeckNode {
  id: string
  name: string
  color: DeckColor
  path: string
  total: number
  new: number
  learning: number
  due: number
  maturity: number
  topics: number
  lastStudied: number | null
  children: DeckNode[]
}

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
