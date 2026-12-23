import { GAP, ROW } from './cardSize'

export interface Place {
  x: number
  y: number
}

export interface Box extends Place {
  width: number
  height: number
}

interface Landing extends Box {
  others: Box[]
}

export interface Landings {
  from: number
  places: Landing[]
  end: Box
}

const ROW_WEIGHT = 2
const STICKY = 60

export interface Span {
  columns: number
  rows: number
}

interface Slot {
  row: number
  column: number
  gap: boolean
}

export function flowed(spans: readonly Span[], columns: number): Slot[] {
  const taken = new Set<number>()
  let row = 0
  let column = 0
  const cellsOf = (span: Span) =>
    Array.from(
      { length: span.rows * span.columns },
      (_, i) => (row + Math.floor(i / span.columns)) * columns + column + (i % span.columns),
    )
  return spans.map((span) => {
    let gap = false
    while (column + span.columns > columns || cellsOf(span).some((cell) => taken.has(cell))) {
      gap ||= !taken.has(row * columns + column)
      column++
      if (column >= columns) {
        column = 0
        row++
      }
    }
    for (const cell of cellsOf(span)) taken.add(cell)
    return { row, column, gap }
  })
}

const spanOf = (size: number, unit: number) => Math.round((size + GAP) / (unit + GAP))

export function gridSpans(grid: HTMLElement) {
  const tracks = getComputedStyle(grid).gridTemplateColumns
  const column = Number.parseFloat(tracks)
  if (Number.isNaN(column)) return null
  const spans = ([...grid.children] as HTMLElement[]).map((cell) => ({
    columns: spanOf(cell.offsetWidth, column),
    rows: spanOf(cell.offsetHeight, ROW),
  }))
  return { spans, columns: tracks.split(' ').length }
}

function placed(order: readonly HTMLElement[], grid: HTMLElement): Box[] {
  const tracks = getComputedStyle(grid).gridTemplateColumns
  const column = Number.parseFloat(tracks)
  const sizes = order.map((cell) => ({ width: cell.offsetWidth, height: cell.offsetHeight }))
  if (Number.isNaN(column)) {
    let y = 0
    return sizes.map((size) => {
      const box = { x: 0, y, ...size }
      y += size.height + GAP
      return box
    })
  }
  const spans = sizes.map(({ width, height }) => ({
    columns: spanOf(width, column),
    rows: spanOf(height, ROW),
  }))
  return flowed(spans, tracks.split(' ').length).map((place, i) => ({
    x: place.column * (column + GAP),
    y: place.row * (ROW + GAP),
    ...sizes[i]!,
  }))
}

export function landings(grid: HTMLElement, from: number): Landings {
  const cells = [...grid.children] as HTMLElement[]
  const places = cells.map((_, to) => {
    const boxes = placed(cells.toSpliced(from, 1).toSpliced(to, 0, cells[from]!), grid)
    return { ...boxes[to]!, others: boxes.toSpliced(to, 1) }
  })
  return { from, places, end: placed([...cells, cells[from]!], grid).at(-1)! }
}

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width - 1 &&
  b.x < a.x + a.width - 1 &&
  a.y < b.y + b.height - 1 &&
  b.y < a.y + a.height - 1

export function readable({ places, end }: Landings, to: number): Box[] {
  const target = places[to]!
  const shown: Box[] = [target]
  const spots = to === places.length - 1 ? places : [end, ...places]
  for (const spot of spots) {
    const replaced = target.others.find(({ x, y }) => x === spot.x && y === spot.y)
    const box = replaced ?? spot
    const clean = replaced || !target.others.some((other) => overlap(other, spot))
    if (clean && !shown.some((other) => overlap(other, box))) shown.push(box)
  }
  return shown
}

export function nearest({ from, places, end }: Landings, by: Place, current: number): number {
  const start = places[from]!
  const last = places.length - 1
  const distance = ({ x, y }: Place) =>
    Math.round(Math.hypot(x - start.x - by.x, (y - start.y - by.y) * ROW_WEIGHT))
  const spots = places.map((place, to) => ({
    to,
    distance: distance(place) - (to === current ? STICKY : 0),
  }))
  if (from !== last)
    spots.push({ to: last, distance: distance(end) - (current === last ? STICKY : 0) })
  return spots.toSorted(
    (a, b) => a.distance - b.distance || Math.abs(a.to - from) - Math.abs(b.to - from),
  )[0]!.to
}
