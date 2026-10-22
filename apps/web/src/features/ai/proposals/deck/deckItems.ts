import type { DeckImpact, ItemImpact } from '../types'

/** A card the deck proposes, as opposed to its topics' material and other changes. */
export const isCard = (item: ItemImpact) => item.kind === 'note' && item.creates === 'notes'

/** The new or existing topic a change belongs to, when it isn't the deck or a card. */
export const topicOf = (deck: DeckImpact, item: ItemImpact): string | null =>
  item.itemId === deck.itemId || isCard(item) || !item.topic ? null : item.topic
