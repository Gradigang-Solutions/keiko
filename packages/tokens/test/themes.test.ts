import { expect, test } from 'vitest'
import { themes, type ThemeColors } from '../src/index.ts'
import { monkeytypeThemes } from '../src/themes/monkeytype.ts'

/** WCAG's relative luminance of `#rrggbb`. */
function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.039_28 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/**
 * A theme keeps its authors' colours, but every text reads at 3:1 at least on the paper and the
 * surfaces, and so does what sits on the accent and on red. Body text reads at 4.5:1 (every
 * editor theme's own foreground does), but on Monkeytype's themes, which keep its text at 3:1
 * where its authors' is fainter.
 */
const grounds = ['paper', 'surface', 'reviewCard'] as const
type Rule = [keyof ThemeColors, keyof ThemeColors, number]
const rules = (id: string): Rule[] => [
  ...grounds.map((on): Rule => ['ink1', on, id in monkeytypeThemes ? 3 : 4.5]),
  ...(['ink2', 'ink3', 'ink4', 'accentText', 'amber', 'green', 'red', 'brown'] as const).flatMap(
    (ink) => grounds.map((on): Rule => [ink, on, 3]),
  ),
  ['onAccent', 'accent', 3],
  ['onRed', 'red', 3],
]

test("every theme reads: every text at 3:1, body text at 4.5:1 but on Monkeytype's", () => {
  const failures = Object.entries(themes).flatMap(([id, { colors }]) =>
    rules(id)
      .filter(([fg, bg, min]) => contrast(colors[fg], colors[bg]) < min)
      .map(
        ([fg, bg, min]) =>
          `${id}: ${fg} on ${bg} ${contrast(colors[fg], colors[bg]).toFixed(2)} < ${min}`,
      ),
  )
  expect(failures).toEqual([])
})
