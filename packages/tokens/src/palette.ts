import { deckColorsFrom, type DeckColorName, type Theme, type ThemeMode } from './theme.ts'

/**
 * A theme from the few colours a palette names (Monkeytype's, an editor theme's): its own colours
 * are kept as they are, contrast included; the tones it has no word for are mixed from them.
 */
export interface Palette {
  name: string
  /** The background. */
  bg: string
  /** The body text. */
  text: string
  /** Faint text: comments, labels. */
  sub: string
  /** A second background (Monkeytype's `subAlt`, an editor's sidebar). */
  subAlt: string
  /** The accent. */
  main: string
  /** The accent as text, when the palette has a darker or lighter one for it. */
  mainText?: string
  /** Errors, destructive actions. */
  error: string
  /** Success and warning, when the palette has them; else plain ones that read on it. */
  green?: string
  amber?: string
  /** Deck colours from the palette, when it has them; else plain ones. */
  hues?: Partial<Record<DeckColorName, string>>
}

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa` as `#rrggbb`, a translucent one laid on `under`. */
function solid(color: string, under = '#000000'): string {
  const digits = color.slice(1)
  const long = digits.length <= 4 ? [...digits].map((c) => c + c).join('') : digits
  if (long.length === 6) return `#${long.toLowerCase()}`
  return mixHex(`#${long.slice(0, 6)}`, under, Number.parseInt(long.slice(6), 16) / 255)
}

const channels = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255] as const
}

/** `amount` (0–1) of `a` over `b`, as `#rrggbb`. */
function mixHex(a: string, b: string, amount: number): string {
  const [x, y] = [channels(a), channels(b)]
  return `#${x
    .map((v, i) => Math.round(v * amount + y[i]! * (1 - amount)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`
}

/** WCAG's relative luminance. */
function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255
    return c <= 0.039_28 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** The first of `options` reading at 3:1 on `ground`, else the one reading best. */
function readable(ground: string, options: string[]) {
  return (
    options.find((option) => contrast(option, ground) >= 3) ??
    options.toSorted((a, b) => contrast(b, ground) - contrast(a, ground))[0]!
  )
}

/**
 * `color` moved toward white or black, whichever reads better on every one of `grounds`, until it
 * reads at `min` on all of them (as it is if it does): a status colour reads even where the
 * palette's own text is faint.
 */
function legible(color: string, grounds: string[], min: number) {
  const worst = (c: string) => Math.min(...grounds.map((ground) => contrast(c, ground)))
  const toward = worst('#ffffff') > worst('#000000') ? '#ffffff' : '#000000'
  for (let step = 0; step <= 10; step++) {
    const next = mixHex(toward, color, step / 10)
    if (worst(next) >= min) return next
  }
  return toward
}

const plainHues: Record<ThemeMode, Record<DeckColorName, string>> = {
  light: {
    terracotta: '#b4532a',
    amber: '#9a6a00',
    green: '#2f7d3a',
    teal: '#1f7a74',
    blue: '#2f64b5',
    violet: '#6a4fc4',
    purple: '#963d9e',
    rose: '#b8325e',
    grey: '#6b6b6b',
  },
  dark: {
    terracotta: '#e07a5f',
    amber: '#e5b33a',
    green: '#6cc070',
    teal: '#4fb8b0',
    blue: '#5b9be0',
    violet: '#9b87f5',
    purple: '#c678dd',
    rose: '#e86f9a',
    grey: '#9a9a9a',
  },
}

export function themeFromPalette(palette: Palette): Theme {
  const bg = solid(palette.bg)
  const [text, sub, subAlt, main, error] = [
    palette.text,
    palette.sub,
    palette.subAlt,
    palette.main,
    palette.error,
  ].map((color) => solid(color, bg)) as [string, string, string, string, string]
  // Dark when its text is lighter than its background, however light that is (Darling, pink).
  const mode: ThemeMode = luminance(bg) < luminance(text) ? 'dark' : 'light'
  const dark = mode === 'dark'
  // Panels lean toward the palette's second background, which its text is made
  // to read on (Monkeytype's keys and fields).
  const surface = mixHex(subAlt, bg, 0.55)
  const green = legible(
    solid(palette.green ?? (dark ? '#4fbf67' : '#2e8540'), bg),
    [bg, surface],
    2.2,
  )
  const amber = legible(
    solid(palette.amber ?? (dark ? '#e5a53a' : '#a8650f'), bg),
    [bg, surface],
    2.2,
  )
  const [r, g, b] = channels(bg)
  return {
    name: palette.name,
    mode,
    colors: {
      paper: bg,
      sidebar: mixHex(text, surface, 0.07),
      surface,
      reviewCard: surface,
      pane: mixHex(text, surface, 0.04),
      line: mixHex(text, bg, dark ? 0.16 : 0.14),
      lineSoft: mixHex(text, bg, dark ? 0.09 : 0.08),
      ink1: text,
      ink2: mixHex(text, bg, 0.85),
      ink3: mixHex(text, bg, 0.7),
      ink4: sub,
      muted: mixHex(sub, bg, 0.6),
      accent: main,
      accentText: palette.mainText ? solid(palette.mainText, bg) : main,
      onAccent: readable(main, [bg, text, '#ffffff', '#000000']),
      amber,
      green,
      red: error,
      onRed: readable(error, [bg, text, '#ffffff', '#000000']),
      brown: mixHex(amber, sub, 0.6),
      warnTint: mixHex(amber, surface, 0.16),
      okTint: mixHex(green, surface, 0.16),
    },
    decks: deckColorsFrom(
      mode,
      { surface, ink1: text },
      { ...plainHues[mode], grey: sub, ...palette.hues },
    ),
    // A drawing's white lands about on the paper.
    drawingInvert: dark ? Math.round((1 - (r + g + b) / 765) * 100) / 100 : 0,
  }
}
