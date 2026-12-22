import type { DeckColor, DeckColorName, Theme, ThemeLogo } from '../theme.ts'

export const light = {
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
  onRed: '#FFFFFF',
  brown: '#8A5A0B',
  warnTint: '#FBF0E4',
  okTint: '#E7F2EB',
}

export const dark = {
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
  onRed: '#FFFFFF',
  brown: '#C99A4A',
  warnTint: '#2E2418',
  okTint: '#1B2A21',
}

const deckPairs: Record<DeckColorName, { tint: string; ink: string }> = {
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

export const decksLight = Object.fromEntries(
  Object.entries(deckPairs).map(([name, { tint, ink }]) => [name, { tint, ink, dot: ink }]),
) as Record<DeckColorName, DeckColor>

export const decksDark = (surface: string) =>
  Object.fromEntries(
    Object.entries(deckPairs).map(([name, { tint, ink }]) => [
      name,
      {
        tint: `color-mix(in srgb, ${ink} 45%, ${surface})`,
        ink: tint,
        dot: `color-mix(in srgb, ${ink} 60%, ${tint})`,
      },
    ]),
  ) as Record<DeckColorName, DeckColor>

export const logoOnLight: ThemeLogo = {
  tile: '#1A1A1F',
  edge: 'transparent',
  front: '#FFFFFF',
  middle: '#CFCFD3',
  back: '#E8492C',
}

export const logoOnDark: ThemeLogo = { ...logoOnLight, edge: '#3A3A43' }

export const keikoThemes = {
  keikoLight: {
    name: 'Keiko Light',
    mode: 'light',
    colors: { ...light, accent: '#3A3A43', accentText: '#3A3A43', onAccent: '#FFFFFF' },
    decks: decksLight,
    drawingInvert: 0,
    dueReviews: light.muted,
    logo: logoOnLight,
  },
  keikoDark: {
    name: 'Keiko Dark',
    mode: 'dark',
    colors: { ...dark, accent: '#C8C8D0', accentText: '#C8C8D0', onAccent: '#1A1A1F' },
    decks: decksDark(dark.surface),
    drawingInvert: 0.92,
    dueReviews: dark.muted,
    logo: logoOnDark,
  },
} satisfies Record<string, Theme>
