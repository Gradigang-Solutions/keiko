import { expect, test } from 'vitest'
import { compacted } from './cardCompact'
import { flowed, type Span } from './cardFlow'

const rowsOf = (spans: readonly Span[], columns: number) =>
  Math.max(...flowed(spans, columns).map((slot, i) => slot.row + spans[i]!.rows))

test('Compact moves a card aside when the one below fits no gap', () => {
  const cards: Record<string, Span> = {
    forecast: { columns: 1, rows: 2 },
    hardestCards: { columns: 2, rows: 4 },
    answers: { columns: 1, rows: 2 },
    stages: { columns: 2, rows: 2 },
  }
  const order = compacted(Object.keys(cards), Object.values(cards), 4)
  expect(rowsOf(Object.values(cards), 4)).toBe(6)
  expect(
    rowsOf(
      order!.map((id) => cards[id]!),
      4,
    ),
  ).toBe(4)
})
