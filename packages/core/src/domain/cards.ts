export const cardTypes = ['basic', 'basicReverse', 'cloze'] as const
export type CardType = (typeof cardTypes)[number]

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

const CLOZE = /\{\{c(\d+)::/gi

/**
 * Cloze numbers used in a field (`{{c1::…}}`, `{{c2::…::hint}}`, `{{C3::…}}` as Anki allows),
 * ascending.
 */
export function clozeNumbers(text: string): number[] {
  const numbers = new Set<number>()
  for (const match of text.matchAll(CLOZE)) {
    const n = Number(match[1])
    if (n > 0) numbers.add(n)
  }
  return [...numbers].toSorted((a, b) => a - b)
}

/**
 * The cards a note produces, by ordinal: basic → [0]; basicReverse → [0, 1] (1 asks the back);
 * cloze → one per cloze number in the front.
 */
export function cardOrdinals(type: CardType, front: string): number[] {
  if (type === 'basic') return [0]
  if (type === 'basicReverse') return [0, 1]
  return clozeNumbers(front)
}
