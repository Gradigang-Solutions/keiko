// A theme's mode alone decides what follows it (shadcn's `dark` variant, the colour scheme, card fit).

export type ThemeMode = 'light' | 'dark'

export interface ThemeColors {
  paper: string
  sidebar: string
  surface: string
  reviewCard: string
  pane: string
  line: string
  lineSoft: string
  ink1: string
  ink2: string
  ink3: string
  ink4: string
  muted: string
  accent: string
  accentText: string
  onAccent: string
  amber: string
  green: string
  red: string
  onRed: string
  brown: string
  warnTint: string
  okTint: string
}

export type DeckColorName =
  'terracotta' | 'amber' | 'green' | 'teal' | 'blue' | 'violet' | 'purple' | 'rose' | 'grey'

/** tint: backgrounds; ink: text on it; dot: small marks. */
export interface DeckColor {
  tint: string
  ink: string
  dot: string
}

export interface ThemeLogo {
  tile: string
  edge: string
  front: string
  middle: string
  back: string
}

export interface Theme {
  /** A proper name: not translated. */
  name: string
  mode: ThemeMode
  colors: ThemeColors
  decks: Record<DeckColorName, DeckColor>
  /** How far drawings on white are inverted on dark (`invert()`, hues turned back); 0 on light. */
  drawingInvert: number
  dueReviews?: string
  logo?: ThemeLogo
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

// Light: the tint faint and the ink deepened to read on it; dark: the tint dimmed, the ink the colour.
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
