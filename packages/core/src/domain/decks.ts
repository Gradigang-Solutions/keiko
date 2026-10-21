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

/** What joins a deck's name to its parents' in a path (`Japanese::Grammar`), as Anki's. */
export const DECK_SEPARATOR = '::'

/**
 * A deck name given as a path (`Japanese :: Grammar`) as the names of the decks along it: split on
 * `::`, each trimmed and in Unicode's composed form (NFC), empty ones left out. A deck's own name
 * never holds `::`.
 */
export function deckPathNames(path: string): string[] {
  return path
    .split(DECK_SEPARATOR)
    .map((name) => name.trim().normalize('NFC'))
    .filter(Boolean)
}

/** What two deck names are compared by: any case, composed (NFC). */
export const deckNameKey = (name: string) => name.normalize('NFC').toLowerCase()

/** The colour a new top-level deck starts with until one is chosen (a subdeck takes its parent's). */
export const DEFAULT_DECK_COLOR: DeckColor = 'blue'

/**
 * The decks with any loop of parents broken: two devices offline can each move a deck under the
 * other, and both moves sync. In each loop, the deck with the smallest id reads as a top-level
 * deck, the rest hang under it as before: the same on every device, from the rows alone. Its row
 * keeps its parent until a move writes it again.
 */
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
