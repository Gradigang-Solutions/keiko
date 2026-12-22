import { flowed, type Span } from './cardFlow'

interface Item {
  id: string
  span: Span
}

function measured(items: readonly Item[], columns: number) {
  const slots = flowed(
    items.map((item) => item.span),
    columns,
  )
  return {
    gaps: slots.flatMap((slot, i) => (slot.gap ? [i] : [])),
    rows: Math.max(0, ...slots.map((slot, i) => slot.row + items[i]!.span.rows)),
    depth: slots.reduce((sum, slot) => sum + slot.row, 0),
  }
}

function improved(items: readonly Item[], columns: number): Item[] | null {
  const now = measured(items, columns)
  for (const gap of now.gaps) {
    for (let from = items.length - 1; from > gap; from--) {
      const next = items.toSpliced(from, 1).toSpliced(gap, 0, items[from]!)
      const { rows, depth } = measured(next, columns)
      if (rows < now.rows || (rows === now.rows && depth < now.depth)) return next
    }
  }
  return null
}

export function compacted(
  ids: readonly string[],
  spans: readonly Span[],
  columns: number,
): string[] | null {
  let items = ids.map((id, i) => ({ id, span: spans[i]! }))
  let changed = false
  for (let next = improved(items, columns); next; next = improved(items, columns)) {
    items = next
    changed = true
  }
  return changed ? items.map((item) => item.id) : null
}

export interface GridLayout {
  ids: readonly string[]
  spans: readonly Span[]
  columns: number
}

export function firstGap({ ids, spans, columns }: GridLayout, { columns: wide, rows }: Span) {
  const span = { columns: Math.min(wide, columns), rows }
  const now = flowed(spans, columns)
  const at = ids.findIndex((_, i) =>
    flowed(spans.toSpliced(i, 0, span), columns)
      .toSpliced(i, 1)
      .every((slot, j) => slot.row === now[j]!.row && slot.column === now[j]!.column),
  )
  return ids[at]
}
