import type { BrowseColumn, BrowseOrder } from '@keiko/commands'

const widths: Record<Exclude<BrowseColumn, 'front'>, number> = {
  tags: 160,
  status: 96,
  due: 96,
  position: 72,
  lapses: 64,
  deck: 150,
  interval: 80,
}

const FRONT_MIN = 200
// px-4 padding plus the checkbox column.
const ROW_CHROME = 32 + 40
// gap-3
const GAP = 12
const dropOrder: readonly BrowseColumn[] = ['position', 'interval', 'deck', 'lapses', 'tags', 'due']

/** The columns that fit in `width`, dropping the least useful first. */
export function fitting(columns: readonly BrowseColumn[], width: number): BrowseColumn[] {
  const kept = new Set(columns)
  const needed = () =>
    ROW_CHROME +
    FRONT_MIN +
    [...kept].reduce((sum, c) => sum + GAP + (c === 'front' ? 0 : widths[c]), 0)
  for (const column of dropOrder) {
    if (needed() <= width) break
    kept.delete(column)
  }
  return columns.filter((c) => kept.has(c))
}

export const gridTemplate = (columns: readonly BrowseColumn[]) =>
  `40px ${columns.map((c) => (c === 'front' ? 'minmax(0,1fr)' : `${widths[c]}px`)).join(' ')}`

export const orderOf: Partial<Record<BrowseColumn, BrowseOrder>> = {
  front: 'front',
  due: 'due',
  position: 'position',
  lapses: 'lapses',
  deck: 'deck',
  interval: 'interval',
}
