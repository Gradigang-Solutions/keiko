/**
 * A theme: every colour the interface draws with, in one place (docs/design/design-system.md).
 * Each theme says whether it is light or dark, and that alone decides what follows the mode
 * (shadcn's `dark` variant, the page's colour scheme, how a card's colours and pictures fit).
 */

export type ThemeMode = 'light' | 'dark'

/** The colours a theme sets. */
export interface ThemeColors {
  /** The app's background. */
  paper: string
  /** The sidebar, segmented tracks. */
  sidebar: string
  /** Cards, panels, dialogs. */
  surface: string
  /** The review card's background. */
  reviewCard: string
  /** Secondary panes, row hover. */
  pane: string
  line: string
  lineSoft: string
  /** Titles and body text. */
  ink1: string
  ink2: string
  ink3: string
  /** Meta and labels. */
  ink4: string
  /** Zero values, and the forecasts' bars. */
  muted: string
  /** Primary actions, new, links, selection, the logo: the fill. */
  accent: string
  /** The accent as text. */
  accentText: string
  /** Text on the accent's fill. */
  onAccent: string
  amber: string
  green: string
  red: string
  /** Text on red (a destructive button). */
  onRed: string
  brown: string
  warnTint: string
  okTint: string
}

export type DeckColorName =
  'terracotta' | 'amber' | 'green' | 'teal' | 'blue' | 'violet' | 'purple' | 'rose' | 'grey'

/** A deck colour on a theme: a tint (backgrounds), an ink (text on it), a dot (small marks). */
export interface DeckColor {
  tint: string
  ink: string
  dot: string
}

export interface Theme {
  /** Its name, as its authors write it (a proper name: not translated). */
  name: string
  mode: ThemeMode
  colors: ThemeColors
  decks: Record<DeckColorName, DeckColor>
  /**
   * How far a card's drawings on white are inverted on a dark theme (`invert()`, hues turned
   * back): white lands about on the paper. Light themes leave drawings as they are.
   */
  drawingInvert: number
}

const deckColorNames: DeckColorName[] = [
  'terracotta',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'purple',
  'rose',
  'grey',
]

const mix = (color: string, percent: number, base: string) =>
  `color-mix(in srgb, ${color} ${percent}%, ${base})`

/**
 * Deck colours from one colour each, taken from a theme's own palette. On a light theme the tint
 * is the colour faint on the surface and the ink the colour deepened toward the theme's ink, so it
 * reads on the tint; on a dark theme the tint is the colour dimmed into the surface and the ink the
 * colour itself, as a theme's bright tones read on its dark.
 */
export function deckColorsFrom(
  mode: ThemeMode,
  colors: Pick<ThemeColors, 'surface' | 'ink1'>,
  hues: Record<DeckColorName, string>,
): Record<DeckColorName, DeckColor> {
  return Object.fromEntries(
    deckColorNames.map((name) => {
      const hue = hues[name]
      return [
        name,
        mode === 'light'
          ? { tint: mix(hue, 14, colors.surface), ink: mix(hue, 70, colors.ink1), dot: hue }
          : { tint: mix(hue, 16, colors.surface), ink: hue, dot: hue },
      ]
    }),
  ) as Record<DeckColorName, DeckColor>
}
