export const deckColors = [
  'terracotta',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'purple',
  'rose',
  'grey',
] as const
export type DeckColor = (typeof deckColors)[number]

export const DECK_SEPARATOR = '::'

export function deckPathNames(path: string): string[] {
  return path
    .split(DECK_SEPARATOR)
    .map((name) => name.trim().normalize('NFC'))
    .filter(Boolean)
}

export const deckNameKey = (name: string) => name.normalize('NFC').toLowerCase()

export const DEFAULT_DECK_COLOR: DeckColor = 'blue'

// Two offline devices can each move a deck under the other. In each loop the smallest id
// reads as top-level, the same on every device; its row keeps its parent.
export function withoutDeckCycles<D extends { id: string; parentId: string | null }>(
  decks: readonly D[],
): D[] {
  const byId = new Map(decks.map((deck) => [deck.id, deck]))
  const cut = new Set<string>()
  const seen = new Set<string>()
  for (const deck of decks) {
    const path: string[] = []
    for (let id: string | null = deck.id; id !== null && byId.has(id) && !seen.has(id);) {
      const at = path.indexOf(id)
      if (at >= 0) {
        cut.add(path.slice(at).reduce((a, b) => (a < b ? a : b)))
        break
      }
      path.push(id)
      id = byId.get(id)!.parentId
    }
    for (const id of path) seen.add(id)
  }
  if (cut.size === 0) return [...decks]
  return decks.map((deck) => (cut.has(deck.id) ? { ...deck, parentId: null } : deck))
}

type DeckInTree = { id: string; name: string; parentId: string | null }

export const byDeckName = (a: DeckInTree, b: DeckInTree): number =>
  a.name.localeCompare(b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function inDeckListOrder<D extends DeckInTree>(decks: readonly D[]): D[] {
  const ids = new Set(decks.map((deck) => deck.id))
  const below = new Map<string | null, D[]>()
  for (const deck of decks) {
    const parentId = deck.parentId !== null && ids.has(deck.parentId) ? deck.parentId : null
    const siblings = below.get(parentId)
    if (siblings) siblings.push(deck)
    else below.set(parentId, [deck])
  }
  const visit = (parentId: string | null): D[] =>
    (below.get(parentId) ?? []).toSorted(byDeckName).flatMap((deck) => [deck, ...visit(deck.id)])
  return visit(null)
}

export function deckLineage<D extends DeckInTree>(
  decks: ReadonlyMap<string, D>,
  deckId: string,
): D[] {
  const lineage: D[] = []
  for (let deck = decks.get(deckId); deck;) {
    lineage.push(deck)
    deck = deck.parentId === null ? undefined : decks.get(deck.parentId)
  }
  return lineage
}
