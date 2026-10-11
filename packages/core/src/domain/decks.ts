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
