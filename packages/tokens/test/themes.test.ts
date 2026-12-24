import { expect, test } from 'vitest'
import {
  themes,
  wallpaperThemesFrom,
  type SystemColors,
  type Theme,
  type ThemeColors,
} from '../src/index.ts'
import { monkeytypeThemes } from '../src/themes/monkeytype.ts'

/** WCAG's relative luminance. */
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

// Monkeytype's themes keep their text at 3:1 where its authors' is fainter.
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

const unreadable = (checked: Record<string, Theme>) =>
  Object.entries(checked).flatMap(([id, { colors }]) =>
    rules(id)
      .filter(([fg, bg, min]) => contrast(colors[fg], colors[bg]) < min)
      .map(
        ([fg, bg, min]) =>
          `${id}: ${fg} on ${bg} ${contrast(colors[fg], colors[bg]).toFixed(2)} < ${min}`,
      ),
  )

const phones: Record<string, SystemColors> = {
  grey: {
    system_neutral1_10: '#fcfcfc',
    system_neutral1_50: '#f1f1f1',
    system_neutral1_100: '#e2e2e2',
    system_neutral1_800: '#303030',
    system_neutral1_900: '#1b1b1b',
    system_neutral2_400: '#919191',
    system_neutral2_500: '#777777',
    system_accent1_200: '#c6c6c6',
    system_accent1_600: '#5e5e5e',
  },
  red: {
    system_neutral1_10: '#fffbff',
    system_neutral1_50: '#fdedeb',
    system_neutral1_100: '#efdfdd',
    system_neutral1_800: '#372e2d',
    system_neutral1_900: '#221a19',
    system_neutral2_400: '#a18c89',
    system_neutral2_500: '#867370',
    system_accent1_200: '#f9b6ad',
    system_accent1_600: '#84514a',
  },
  yellow: {
    system_neutral1_10: '#fffdf1',
    system_neutral1_50: '#fbf3ad',
    system_neutral1_100: '#ece5a0',
    system_neutral1_800: '#353100',
    system_neutral1_900: '#1f1c00',
    system_neutral2_400: '#9a9343',
    system_neutral2_500: '#80792c',
    system_accent1_200: '#e9c400',
    system_accent1_600: '#705d00',
  },
  green: {
    system_neutral1_10: '#f5fff4',
    system_neutral1_50: '#cbfcda',
    system_neutral1_100: '#bdeecc',
    system_neutral1_800: '#093821',
    system_neutral1_900: '#002110',
    system_neutral2_400: '#5e9e77',
    system_neutral2_500: '#44845e',
    system_accent1_200: '#48e26e',
    system_accent1_600: '#006e2a',
  },
  blue: {
    system_neutral1_10: '#fdfbff',
    system_neutral1_50: '#f1f0f6',
    system_neutral1_100: '#e2e2e7',
    system_neutral1_800: '#2f3034',
    system_neutral1_900: '#1a1c1f',
    system_neutral2_400: '#8d909a',
    system_neutral2_500: '#747780',
    system_accent1_200: '#b4c7ed',
    system_accent1_600: '#4c5f80',
  },
  violet: {
    system_neutral1_10: '#fffbff',
    system_neutral1_50: '#ffebfd',
    system_neutral1_100: '#f1dcf0',
    system_neutral1_800: '#392c3b',
    system_neutral1_900: '#231725',
    system_neutral2_400: '#ac83b2',
    system_neutral2_500: '#916997',
    system_accent1_200: '#e8b5ef',
    system_accent1_600: '#794f81',
  },
}

test("every theme reads: every text at 3:1, body text at 4.5:1 but on Monkeytype's", () => {
  expect(unreadable(themes)).toEqual([])
})

test('a theme made from the colours of a phone’s wallpaper reads too, light and dark', () => {
  for (const colors of Object.values(phones)) {
    const made = wallpaperThemesFrom(colors)
    expect(unreadable({ ...made })).toEqual([])
    expect([made.wallpaperLight.mode, made.wallpaperDark.mode]).toEqual(['light', 'dark'])
  }
})
