/**
 * Design tokens (docs/design/design-system.md), as plain values for every platform: CSS custom
 * properties on web (`cssVariables`), style objects on React Native. No framework code.
 */

export type ThemeName = 'light' | 'dark'

/** The colours a theme sets. */
export interface Palette {
  paper: string
  sidebar: string
  surface: string
  /** The review card's background (the surface, on every palette so far). */
  reviewCard: string
  pane: string
  line: string
  lineSoft: string
  ink1: string
  ink2: string
  ink3: string
  ink4: string
  muted: string
  amber: string
  green: string
  red: string
  brown: string
  warnTint: string
  okTint: string
}

export const palettes: Record<ThemeName, Palette> = {
  light: {
    paper: '#FAFAF8',
    sidebar: '#F3F3F0',
    surface: '#FFFFFF',
    reviewCard: '#FFFFFF',
    pane: '#F7F7F4',
    line: '#E6E5E1',
    lineSoft: '#EEEDEA',
    ink1: '#1A1A1F',
    ink2: '#3D3D46',
    ink3: '#55555F',
    ink4: '#6B6B75',
    muted: '#A3A3AB',
    amber: '#C2620A',
    green: '#2F7D4F',
    red: '#B4471A',
    brown: '#8A5A0B',
    warnTint: '#FBF0E4',
    okTint: '#E7F2EB',
  },
  // A draft (design-system.md): what it leaves open is filled in close to its values.
  dark: {
    paper: '#141417',
    sidebar: '#18181C',
    surface: '#1C1C21',
    reviewCard: '#1C1C21',
    pane: '#19191D',
    line: '#2A2A30',
    lineSoft: '#242429',
    ink1: '#ECECEF',
    ink2: '#C4C4CC',
    ink3: '#9A9AA4',
    ink4: '#85858F',
    muted: '#5E5E67',
    amber: '#E0913F',
    green: '#5FB383',
    red: '#E06A4A',
    brown: '#C99A4A',
    warnTint: '#2E2418',
    okTint: '#1B2A21',
  },
}

/**
 * The dark theme on black, for OLED screens (Appearance → Pure black): the page and the sidebar
 * black, what sits on them (the review card too) barely lifted, so lines draw the edges; its inks
 * and colours are dark's.
 */
export const pureBlack: Palette = {
  ...palettes.dark,
  paper: '#000000',
  sidebar: '#000000',
  surface: '#0B0B0D',
  reviewCard: '#0B0B0D',
  pane: '#08080A',
  line: '#26262B',
  lineSoft: '#1C1C20',
  warnTint: '#211A11',
  okTint: '#111C15',
}

/** A theme's colours: `black` puts the dark theme on black (`pureBlack`). */
export const paletteOf = (theme: ThemeName, black = false): Palette =>
  theme === 'dark' && black ? pureBlack : palettes[theme]

export type AccentName = 'fuji' | 'aiIro' | 'ruri' | 'aotake'

/** An accent: its colour on light, and on dark a fill and a text tint. */
export interface Accent {
  light: string
  darkFill: string
  darkText: string
}

export const accents: Record<AccentName, Accent> = {
  fuji: { light: '#5847C2', darkFill: '#6553D6', darkText: '#AEA2F2' },
  // Only Fuji's dark values are designed; the others are drafts in the same spirit.
  aiIro: { light: '#3D5682', darkFill: '#4E6A9C', darkText: '#A9BCDD' },
  ruri: { light: '#2756C5', darkFill: '#3A68D6', darkText: '#A4BCF2' },
  aotake: { light: '#1B6A73', darkFill: '#24808A', darkText: '#94D0D6' },
}

/** The `appearance.accent` setting: a named accent or a custom colour. */
export type AccentSetting = AccentName | { custom: string }

export type DeckColorName =
  'terracotta' | 'amber' | 'green' | 'teal' | 'blue' | 'violet' | 'purple' | 'rose' | 'grey'

/** Deck colours: a tint (backgrounds) and an ink (text, dots), on light. */
export const deckColors: Record<DeckColorName, { tint: string; ink: string }> = {
  terracotta: { tint: '#FBE9DF', ink: '#9A3A12' },
  amber: { tint: '#F5ECD9', ink: '#7A4A07' },
  green: { tint: '#E2F1E8', ink: '#1F5E3A' },
  teal: { tint: '#DFEFEF', ink: '#1E5F5C' },
  blue: { tint: '#E6EAF8', ink: '#2E3F73' },
  violet: { tint: '#ECE8F8', ink: '#4A3A9E' },
  purple: { tint: '#F1E6F6', ink: '#6A2E8A' },
  rose: { tint: '#F8E4E8', ink: '#8A2E45' },
  grey: { tint: '#ECECE8', ink: '#3D3D46' },
}

export const fonts = {
  serif: "'Newsreader', Georgia, serif",
  sans: "'Geist', ui-sans-serif, system-ui, sans-serif",
  mono: "'Geist Mono', ui-monospace, monospace",
  logo: "'Noto Serif JP', 'Hiragino Mincho ProN', 'Yu Mincho', serif",
}

/** Spacing steps, px (4 px base). */
export const space = [4, 8, 12, 16, 20, 24, 28, 32, 40] as const

/** Corner radii, px. */
export const radius = {
  kbd: 5,
  nav: 7,
  control: 8,
  grade: 11,
  card: 14,
  dialog: 16,
  mobileCard: 20,
} as const

/** Fixed sizes of the layout, px. */
export const layout = {
  sidebar: 232,
  topBar: 52,
  search: 320,
  newButton: 112,
  content: 1240,
  contentPadding: 28,
  reviewColumn: 640,
  sidePanel: 392,
  pane: 256,
} as const

const kebab = (name: string) => name.replaceAll(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`)

/** The colour of an accent setting on a theme: its fill, and the tint text uses. */
export function accentColors(setting: AccentSetting, theme: ThemeName) {
  if (typeof setting === 'object') return { fill: setting.custom, text: setting.custom }
  const accent = accents[setting]
  return theme === 'light'
    ? { fill: accent.light, text: accent.light }
    : { fill: accent.darkFill, text: accent.darkText }
}

/**
 * The CSS custom properties for a theme and accent (the dark theme on black with `black`):
 * `--paper`, `--ink-1`, `--accent`, `--deck-blue-tint`… Soft accent tints are mixed in CSS
 * (`--accent-soft`), so a custom accent gets them too.
 */
export function cssVariables(
  theme: ThemeName,
  accent: AccentSetting,
  black = false,
): Record<string, string> {
  const palette = paletteOf(theme, black)
  const variables: Record<string, string> = {}
  for (const [name, value] of Object.entries(palette)) variables[`--${kebab(name)}`] = value
  const { fill, text } = accentColors(accent, theme)
  variables['--accent'] = fill
  variables['--accent-text'] = text
  variables['--accent-soft'] = `color-mix(in srgb, ${fill} 9%, ${palette.surface})`
  variables['--accent-soft-2'] = `color-mix(in srgb, ${fill} 16%, ${palette.surface})`
  for (const [name, { tint, ink }] of Object.entries(deckColors)) {
    // On dark, the tint is the ink mixed into the surface and the ink is the light tint.
    variables[`--deck-${name}-tint`] =
      theme === 'light' ? tint : `color-mix(in srgb, ${ink} 45%, ${palette.surface})`
    variables[`--deck-${name}-ink`] = theme === 'light' ? ink : tint
    // A small mark of the deck's colour (a select's swatch, a topic's dot): its strong colour on
    // light; on dark, the tile's colour a little stronger, not the light tint its text uses.
    variables[`--deck-${name}-dot`] =
      theme === 'light' ? ink : `color-mix(in srgb, ${ink} 60%, ${tint})`
  }
  return variables
}
