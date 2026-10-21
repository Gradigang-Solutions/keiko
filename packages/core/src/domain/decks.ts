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
