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
 * A theme keeps its authors' contrast, low as some keep their comments: only a value set by
 * mistake is caught. Body text reads at 4.5:1 on the paper and the surfaces (every theme's own
 * foreground does); any other text, the status colours and what sits on the accent and on red
 * stay at least 1.8:1, never close to invisible. Monkeytype's themes keep its colours as they
 * are, faint as some are: only what Keiko adds is checked (text on the accent and on red, green
 * and amber, which Monkeytype has no word for).
 */
const grounds = ['paper', 'surface', 'reviewCard'] as const
const rules: [keyof ThemeColors, keyof ThemeColors, number][] = [
  ...grounds.map((on) => ['ink1', on, 4.5] as [keyof ThemeColors, keyof ThemeColors, number]),
  ...(['ink2', 'ink3', 'ink4', 'accentText', 'amber', 'green', 'red', 'brown'] as const).flatMap(
    (ink) => grounds.map((on) => [ink, on, 1.8] as [keyof ThemeColors, keyof ThemeColors, number]),
  ),
  ['onAccent', 'accent', 1.8],
  ['onRed', 'red', 1.8],
]

const added = new Set<keyof ThemeColors>(['onAccent', 'onRed', 'green', 'amber'])

test('every theme reads: body text at 4.5:1, nothing else close to invisible', () => {
  const failures = Object.entries(themes).flatMap(([id, { colors }]) =>
    rules
      .filter(([fg]) => !(id in monkeytypeThemes) || added.has(fg))
      .filter(([fg, bg, min]) => contrast(colors[fg], colors[bg]) < min)
      .map(
        ([fg, bg, min]) =>
          `${id}: ${fg} on ${bg} ${contrast(colors[fg], colors[bg]).toFixed(2)} < ${min}`,
      ),
  )
  expect(failures).toEqual([])
})
