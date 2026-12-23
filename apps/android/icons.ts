import { iconLogos, logoCards, type Build } from '@keiko/tokens'
import { join } from 'node:path'
import { color, values, writeResource } from './resource.ts'
import { grown, outline, turned, without, type Point, type Rect } from './shapes.ts'

const PIVOT: Point = [16, 30]
const GAP = 1.5
const STROKE = 2.5
const SCALE = 1.1025
const fades = { back: 0.4, middle: 0.65, front: 1 }
const folders: Record<Build, string> = { keiko: 'main', rc: 'rc', dev: 'debug' }

const cardOf = ({ top, height }: (typeof logoCards)[number]): Rect => ({
  x: 0,
  y: top,
  width: 21,
  height,
  radius: 5,
})

const path = (points: Point[]) =>
  `M${points.map((point) => point.map((value) => value.toFixed(2)).join(',')).join('L')}Z`

const shape = (points: Point[], attributes: Record<string, string | number>) =>
  [
    '        <path',
    ...Object.entries(attributes).map(([name, value]) => `            android:${name}="${value}"`),
    `            android:pathData="${path(points)}" />`,
  ].join('\n')

const vector = (shapes: string[]) =>
  `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:scaleX="${SCALE}"
        android:scaleY="${SCALE}"
        android:translateX="${54 - 14.92 * SCALE}"
        android:translateY="${54 - 18.39 * SCALE}">
${shapes.join('\n')}
    </group>
</vector>`

const cards = logoCards.map((card, i) => ({
  ...card,
  visible: logoCards
    .slice(i + 1)
    .reduce(
      (left, above) =>
        without(left, turned(outline(grown(cardOf(above), GAP)), above.angle, PIVOT)),
      turned(outline(cardOf(card)), card.angle, PIVOT),
    ),
}))

const mark = vector(
  cards.map(({ name, visible }) => shape(visible, { fillColor: `@color/icon_${name}` })),
)

function monochrome(build: Build): string {
  const shapes = cards.map((card) => {
    if (build !== 'dev' || card.name !== 'front') {
      return shape(card.visible, { fillColor: '#FFFFFF', fillAlpha: fades[card.name] })
    }
    const ring = turned(outline(grown(cardOf(card), -STROKE / 2)), card.angle, PIVOT)
    return shape(ring, { strokeColor: '#FFFFFF', strokeWidth: STROKE })
  })
  const dot = outline({ x: 25.02, y: 28.49, width: 9.4, height: 9.4, radius: 4.7 })
  return vector(build === 'rc' ? [...shapes, shape(dot, { fillColor: '#FFFFFF' })] : shapes)
}

function small(): string {
  const points = cards.flatMap(({ visible }) => visible)
  const across = points.map(([x]) => x)
  const down = points.map(([, y]) => y)
  const [left, right] = [Math.min(...across), Math.max(...across)]
  const [top, bottom] = [Math.min(...down), Math.max(...down)]
  const side = Math.max(right - left, bottom - top) * (24 / 20)
  return `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="${side.toFixed(2)}"
    android:viewportHeight="${side.toFixed(2)}">
    <group
        android:translateX="${((side - left - right) / 2).toFixed(2)}"
        android:translateY="${((side - top - bottom) / 2).toFixed(2)}">
${cards.map(({ visible }) => shape(visible, { fillColor: '#FFFFFF' })).join('\n')}
    </group>
</vector>`
}

export function writeIcons(sources: string): void {
  writeResource(join(sources, 'main/res/drawable/ic_mark.xml'), mark)
  writeResource(join(sources, 'main/res/drawable/ic_reminder.xml'), small())
  for (const build of Object.keys(folders) as Build[]) {
    const res = join(sources, folders[build], 'res')
    const { tile, front, middle, back } = iconLogos[build]
    writeResource(
      join(res, 'values/icon_colors.xml'),
      values(
        Object.entries({ tile, front, middle, back }).map(([name, value]) =>
          color(`icon_${name}`, value),
        ),
      ),
    )
    writeResource(join(res, 'drawable/ic_mark_monochrome.xml'), monochrome(build))
  }
}
