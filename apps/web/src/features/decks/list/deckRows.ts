import type { DeckNode } from '@keiko/commands'
import { flatDecks } from '@/lib/content/flatDecks'

export type DeckRowItem = { deck: DeckNode; depth: number }

export const COLUMNS = 'minmax(0,1fr) 52px 52px 52px 110px 40px'
export const PHONE_COLUMNS = 'minmax(0,1fr) 36px 36px 36px 16px'

/** The rows to show: a filter keeps the decks matching it and their parents, and opens them all. */
export function deckRows(
  decks: readonly DeckNode[],
  collapsed: ReadonlySet<string>,
  filter: string,
): DeckRowItem[] {
  const rows: DeckRowItem[] = []
  const needle = filter.trim().toLowerCase()
  const matches = (deck: DeckNode): boolean =>
    deck.path.toLowerCase().includes(needle) || deck.children.some(matches)
  const visit = (nodes: readonly DeckNode[], depth: number) => {
    for (const deck of nodes) {
      if (needle && !matches(deck)) continue
      rows.push({ deck, depth })
      if (!collapsed.has(deck.id) || needle) visit(deck.children, depth + 1)
    }
  }
  visit(decks, 0)
  return rows
}

/** The deck to show first: the last one shown, else the last studied, else the busiest. */
export function firstDeck(decks: readonly DeckNode[], last: string | null): string | null {
  const all = flatDecks(decks)
  if (last && all.some((deck) => deck.id === last)) return last
  const studied = all
    .filter((deck) => deck.lastStudied !== null)
    .toSorted((a, b) => b.lastStudied! - a.lastStudied!)[0]
  const busiest = all.toSorted((a, b) => b.due + b.learning - (a.due + a.learning))[0]
  return studied?.id ?? busiest?.id ?? null
}
