import { after, flowed, startOf, type Flow, type Span } from './cardFlow'

const MAX_STEPS = 20_000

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

function raised(items: readonly Item[], columns: number): readonly Item[] {
  let best = items
  for (let next = improved(best, columns); next; next = improved(best, columns)) best = next
  return best
}

function packed(items: readonly Item[], columns: number): readonly Item[] {
  const area = items.reduce((sum, { span }) => sum + span.columns * span.rows, 0)
  const least = Math.max(Math.ceil(area / columns), ...items.map(({ span }) => span.rows))
  let steps = 0

  function within(rows: number): Item[] | null {
    const failed = new Set<string>()
    const search = (flow: Flow, left: readonly Item[]): Item[] | null => {
      if (left.length === 0) return []
      const shapes = left.map(({ span }) => `${span.columns}x${span.rows}`)
      const state = [flow.row, flow.column, flow.bottoms, shapes.toSorted()].join()
      if (failed.has(state)) return null
      for (const [i, item] of left.entries()) {
        if (shapes.indexOf(shapes[i]!) < i) continue
        if (++steps > MAX_STEPS) return null
        const next = after(flow, item.span)
        if (next.row + item.span.rows > rows || next.empty > rows * columns - area) continue
        const rest = search(next, left.toSpliced(i, 1))
        if (rest) return [item, ...rest]
      }
      failed.add(state)
      return null
    }
    return search(startOf(columns), items)
  }

  let best = items
  for (let { rows } = measured(items, columns); rows > least; rows = measured(best, columns).rows) {
    const shorter = within(rows - 1)
    if (!shorter) break
    best = shorter
  }
  return best
}

export function compacted(
  ids: readonly string[],
  spans: readonly Span[],
  columns: number,
): string[] | null {
  const items = ids.map((id, i) => ({ id, span: spans[i]! }))
  const next = raised(packed(raised(items, columns), columns), columns)
  return next.some((item, i) => item.id !== ids[i]) ? next.map((item) => item.id) : null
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
