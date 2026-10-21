import type { CardRow } from '../tables.ts'

/**
 * A new card's position: its place in the new-card order. This file is its only definition;
 * search (`prop:pos`, sort by position or due), the queue, export, `card.reposition` and a
 * proposal's impact all read it from here.
 */

/** Digits of a position in a new-order key: positions from 0 to 10¹² − 1 sort as numbers do. */
export const NEW_ORDER_DIGITS = 12

/**
 * Where `card.reposition`'s positions count down from (each call's cards just before the last
 * call's in the same run). One digit short of `NEW_ORDER_DIGITS`, so every position it gives
 * sorts as a number, with room for a library's cards many times over.
 */
export const FRONT_POSITIONS = 10 ** (NEW_ORDER_DIGITS - 1)

/**
 * A place in the new-card order: a run's HLC, then a position in that run. The position counts
 * everything else the run ordered too (`ctx.clock.order()`), so it has room for very large runs.
 */
export function newOrderKey(hlc: string, position: number): string {
  return `${hlc}#${String(position).padStart(NEW_ORDER_DIGITS, '0')}`
}

type Placed = Pick<CardRow, 'id' | 'noteId' | 'createdHlc' | 'createdPosition' | 'order'>

/**
 * A card's place in the new-card order (`newOrderKey`): its `order` when it has one (an imported
 * card's place in its source, or where `card.reposition` put it), else its creating run and its
 * position in that run. The same on every device, studied or suspended alike.
 */
export function newCardOrder(card: Placed): string {
  return card.order
    ? newOrderKey(card.order.hlc, card.order.position)
    : newOrderKey(card.createdHlc, card.createdPosition)
}

/** Cards in the new-card order: `newCardOrder`, then the id (as the new-card index reads them). */
export function byNewOrder(a: Placed, b: Placed): number {
  const x = newCardOrder(a)
  const y = newCardOrder(b)
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * Each card's position as Anki numbers new cards: 1, 2, 3… in the new-card order (`byNewOrder`).
 * One sibling rule: a card shares the position of the card before it when both sit at the same
 * place (an imported note's cards share their Anki position), or when they're of one note and
 * were placed by one run (made together, imported together, repositioned together). Studied
 * cards keep the place they had while new (Anki's original position), so studying doesn't
 * renumber the rest; suspended ones keep theirs too.
 */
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
