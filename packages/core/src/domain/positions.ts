import type { CardRow } from '../tables.ts'

const NEW_ORDER_DIGITS = 12

// One digit short of `NEW_ORDER_DIGITS`, so every position it gives sorts as a number.
export const FRONT_POSITIONS = 10 ** (NEW_ORDER_DIGITS - 1)

function newOrderKey(hlc: string, position: number): string {
  return `${hlc}#${String(position).padStart(NEW_ORDER_DIGITS, '0')}`
}

type Placed = Pick<CardRow, 'id' | 'noteId' | 'createdHlc' | 'createdPosition' | 'order'>

export function newCardOrder(card: Placed): string {
  return card.order
    ? newOrderKey(card.order.hlc, card.order.position)
    : newOrderKey(card.createdHlc, card.createdPosition)
}

export function byNewOrder(a: Placed, b: Placed): number {
  const x = newCardOrder(a)
  const y = newCardOrder(b)
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

// As Anki numbers new cards. Studied and suspended cards keep their place (Anki's original
// position), so studying doesn't renumber the rest.
export function newPositions(cards: readonly Placed[]): Map<string, number> {
  const positions = new Map<string, number>()
  let position = 0
  let last: { order: string; run: string; noteId: string } | null = null
  for (const card of cards.toSorted(byNewOrder)) {
    const order = newCardOrder(card)
    const run = card.order?.hlc ?? card.createdHlc
    const together =
      last !== null && (last.order === order || (last.run === run && last.noteId === card.noteId))
    if (!together) position++
    positions.set(card.id, position)
    last = { order, run, noteId: card.noteId }
  }
  return positions
}
