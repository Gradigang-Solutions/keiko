import { STATS_COLUMNS, statsCardSpecs, type StatsCard } from '@keiko/commands'

export const ROW = 120
export const GAP = 16

export interface CardSize {
  width: number
  height: number
}

const figuresPerRow: Record<number, number> = { 1: 1, 2: 3, 3: 4, 4: 5 }

export const figureColumns = (card: StatsCard) =>
  Math.min(card.figures?.length ?? 1, figuresPerRow[card.width] ?? 1)

export const pixelsOf = (rows: number) => rows * ROW + (rows - 1) * GAP

export function rowsOf(card: StatsCard, content: number | null): number {
  if (card.kind === 'figures') return Math.ceil((card.figures?.length ?? 1) / figureColumns(card))
  if (content === null) return card.height
  const needed = Math.ceil((content + GAP) / (ROW + GAP))
  return Math.min(card.height, Math.max(statsCardSpecs[card.kind].height.min, needed))
}

const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function sizeAt(
  card: StatsCard,
  cell: { width: number; height: number },
  column: number,
): CardSize {
  const { width, height } = statsCardSpecs[card.kind]
  return {
    width: within(Math.round((cell.width + GAP) / (column + GAP)), width.min, STATS_COLUMNS),
    height: within(Math.round((cell.height + GAP) / (ROW + GAP)), height.min, height.max),
  }
}

export function steppedSize(
  card: StatsCard,
  cell: { width: number; height: number },
  columns: { width: number; count: number },
  by: CardSize,
): CardSize {
  const spec = statsCardSpecs[card.kind]
  const seen = sizeAt(card, cell, columns.width)
  const width = within(seen.width + by.width, spec.width.min, columns.count)
  const height = within(seen.height + by.height, spec.height.min, spec.height.max)
  const fits = by.height > 0 && seen.height < card.height
  return {
    width: by.width === 0 || width === seen.width ? card.width : width,
    height: by.height === 0 || fits ? card.height : height,
  }
}

export function reordered(ids: readonly string[], id: string, over: string): string[] {
  const rest = ids.filter((other) => other !== id)
  return rest.toSpliced(ids.indexOf(over), 0, id)
}
