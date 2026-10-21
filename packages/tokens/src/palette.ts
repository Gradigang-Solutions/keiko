import { colord, extend, type Plugin } from 'colord'
import a11yPlugin from 'colord/plugins/a11y'
import mixPlugin from 'colord/plugins/mix'
import { deckColorsFrom, type DeckColorName, type Theme, type ThemeMode } from './theme.ts'

/** Its own colours are kept, but text reading under 3:1 is moved until it does; missing tones are mixed. */
export interface Palette {
  name: string
  bg: string
  text: string
  /** Faint text. */
  sub: string
  /** A second background (Monkeytype's `subAlt`, an editor's sidebar). */
  subAlt: string
  /** The accent. */
  main: string
  /** The accent as text, when the palette has one. */
  mainText?: string
  error: string
  /** Else plain ones that read on it. */
  green?: string
  amber?: string
  /** Else plain ones. */
  hues?: Partial<Record<DeckColorName, string>>
}

// Typed as CommonJS modules under nodenext; the ESM build's default export is the plugin.
extend([a11yPlugin, mixPlugin] as unknown as Plugin[])

/** `amount` (0–1) of `a` over `b`, as layers composite. */
const mixHex = (a: string, b: string, amount: number) => colord(b).mix(a, amount, 'rgb').toHex()

/** A translucent one laid on `under`. */
function solid(color: string, under = '#000000'): string {
  const parsed = colord(color)
  const alpha = parsed.alpha()
  return alpha === 1 ? parsed.toHex() : mixHex(parsed.alpha(1).toHex(), under, alpha)
}

/** WCAG's. */
const luminance = (color: string) => colord(color).luminance()
export const contrast = (a: string, b: string) => colord(a).contrast(b)

function readable(ground: string, options: string[]) {
  return (
    options.find((option) => contrast(option, ground) >= 3) ??
    options.toSorted((a, b) => contrast(b, ground) - contrast(a, ground))[0]!
  )
}

const textContrast = 3

const worstOn = (color: string, grounds: string[]) =>
  Math.min(...grounds.map((ground) => contrast(color, ground)))

function legible(color: string, grounds: string[], toward: string) {
  for (let step = 0; step <= 50; step++) {
    const next = mixHex(toward, color, step / 50)
    if (worstOn(next, grounds) >= textContrast) return next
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

/** Where even white or black wouldn't read (Darling's white on pale pink), `fallback` moves the other way. */
function readableOn(grounds: string[], color: string, fallback = color) {
  const [bg] = grounds as [string]
  const own = luminance(bg) < luminance(color) ? '#ffffff' : '#000000'
  return worstOn(own, grounds) >= textContrast
    ? legible(color, grounds, own)
    : legible(fallback, grounds, own === '#ffffff' ? '#000000' : '#ffffff')
}

export function themeFromPalette(palette: Palette): Theme {
  const bg = solid(palette.bg)
  const [sub, subAlt, main, error] = [palette.sub, palette.subAlt, palette.main, palette.error].map(
    (color) => solid(color, bg),
  ) as [string, string, string, string]
  // Panels lean toward `subAlt`, which its text is made to read on (Monkeytype's keys and fields).
  const surface = mixHex(subAlt, bg, 0.55)
  const grounds = [bg, surface]
  // Text that can't read turns to the background deepened: a tone of the theme's own, not a grey.
  const text = readableOn(grounds, solid(palette.text, bg), bg)
  // Dark when its text is lighter than its background, however light that is.
  const mode: ThemeMode = luminance(bg) < luminance(text) ? 'dark' : 'light'
  const dark = mode === 'dark'
  /** The palette's text colour (an accent) stays its text. */
  const asText = (color: string) =>
    solid(color, bg) === solid(palette.text, bg) ? text : readableOn(grounds, solid(color, bg))
  const green = asText(palette.green ?? (dark ? '#4fbf67' : '#2e8540'))
  const amber = asText(palette.amber ?? (dark ? '#e5a53a' : '#a8650f'))
  const red = asText(error)
  const { r, g, b } = colord(bg).toRgb()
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
      ink2: asText(mixHex(text, bg, 0.85)),
      ink3: asText(mixHex(text, bg, 0.7)),
      ink4: asText(sub),
      muted: mixHex(sub, bg, 0.6),
      accent: main,
      accentText: asText(palette.mainText ?? main),
      onAccent: readable(main, [bg, text, '#ffffff', '#000000']),
      amber,
      green,
      red,
      onRed: readable(red, [bg, text, '#ffffff', '#000000']),
      brown: asText(mixHex(amber, sub, 0.6)),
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
