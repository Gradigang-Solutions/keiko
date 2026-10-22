import type { DeckImpact, ItemImpact } from '../types'

export const isCard = (item: ItemImpact) => item.kind === 'note' && item.creates === 'notes'

export const topicOf = (deck: DeckImpact, item: ItemImpact): string | null =>
  item.itemId === deck.itemId || isCard(item) || !item.topic ? null : item.topic
