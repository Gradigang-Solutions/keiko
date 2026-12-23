export type Point = readonly [x: number, y: number]

const ARC_STEPS = 16

export interface Rect {
  x: number
  y: number
  width: number
  height: number
  radius: number
}

export const grown = ({ x, y, width, height, radius }: Rect, by: number): Rect => ({
  x: x - by,
  y: y - by,
  width: width + 2 * by,
  height: height + 2 * by,
  radius: radius + by,
})

export function outline({ x, y, width, height, radius }: Rect): Point[] {
  const corners = [
    { cx: x + width - radius, cy: y + radius, from: -90 },
    { cx: x + width - radius, cy: y + height - radius, from: 0 },
    { cx: x + radius, cy: y + height - radius, from: 90 },
    { cx: x + radius, cy: y + radius, from: 180 },
  ]
  return corners.flatMap(({ cx, cy, from }) =>
    Array.from({ length: ARC_STEPS + 1 }, (_, step): Point => {
      const turn = ((from + (90 * step) / ARC_STEPS) * Math.PI) / 180
      return [cx + radius * Math.cos(turn), cy + radius * Math.sin(turn)]
    }),
  )
}

export const turned = (points: Point[], degrees: number, [px, py]: Point): Point[] => {
  const turn = (degrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  return points.map(([x, y]) => [
    px + (x - px) * cos - (y - py) * sin,
    py + (x - px) * sin + (y - py) * cos,
  ])
}

const edgesOf = (shape: Point[]) =>
  shape.map((from, i) => [from, shape[(i + 1) % shape.length]!] as const)

const contains = (shape: Point[], [x, y]: Point) =>
  edgesOf(shape).filter(
    ([a, b]) => a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]),
  ).length %
    2 ===
  1

function crossing([a, b]: readonly [Point, Point], [c, d]: readonly [Point, Point]): Point | null {
  const [rx, ry, sx, sy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]]
  const across = rx * sy - ry * sx
  if (across === 0) return null
  const along = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / across
  const other = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / across
  return along >= 0 && along < 1 && other >= 0 && other < 1
    ? [a[0] + along * rx, a[1] + along * ry]
    : null
}

const splitAt = (shape: Point[], other: Point[]) =>
  edgesOf(shape).flatMap((edge) => [
    { point: edge[0], cut: false },
    ...edgesOf(other).flatMap((side) => {
      const point = crossing(edge, side)
      return point ? [{ point, cut: true }] : []
    }),
  ])

const from = <T>(items: T[], start: number) => [...items.slice(start), ...items.slice(0, start)]

export function without(shape: Point[], hole: Point[]): Point[] {
  const cut = splitAt(shape, hole)
  const cuts = cut.flatMap(({ cut: isCut }, i) => (isCut ? [i] : []))
  if (cuts.length === 0) return shape
  if (cuts.length !== 2) throw new Error(`The outlines cross ${cuts.length} times, not twice`)
  const leaving = cuts.find((i) => !contains(hole, cut[(i + 1) % cut.length]!.point))!
  const kept = from(cut, leaving)
  const outside = kept.slice(0, kept.findIndex(({ cut: isCut }, i) => isCut && i > 0) + 1)
  const inner = from(
    hole,
    hole.findIndex((point, i) => contains(shape, point) && !contains(shape, hole.at(i - 1)!)),
  ).filter((point) => contains(shape, point))
  return [...outside.map(({ point }) => point), ...inner.toReversed()]
}
