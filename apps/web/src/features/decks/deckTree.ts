import { useMemo } from 'react'
import { useQuery } from '@/lib/read/useQuery'

type DeckTree = readonly { id: string; children: DeckTree }[]

function findDeck<T extends DeckTree>(tree: T, deckId: string): T[number] | undefined {
  for (const deck of tree) {
    if (deck.id === deckId) return deck
    const below = findDeck(deck.children, deckId)
    if (below) return below
  }
  return undefined
}

/** The deck and every deck under it; the deck alone when the tree doesn't hold it. */
function subtreeIds(tree: DeckTree, deckId: string): Set<string> {
  const under = new Set<string>()
  const add = (deck: DeckTree[number]) => {
    under.add(deck.id)
    for (const child of deck.children) add(child)
  }
  const deck = findDeck(tree, deckId)
  if (deck) add(deck)
  else under.add(deckId)
  return under
}

export function useSubtree(deckId: string): ReadonlySet<string> | undefined {
  const tree = useQuery('deck.list', undefined)
  return useMemo(() => (tree ? subtreeIds(tree, deckId) : undefined), [tree, deckId])
}

export function useDeckNode(deckId: string) {
  const tree = useQuery('deck.list', undefined)
  return tree && findDeck(tree, deckId)
}
