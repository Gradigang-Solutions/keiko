import type { Theme, ThemeColors } from '../theme.ts'
import { dark, decksDark, decksLight, light, logoOnDark, logoOnLight } from './keiko.ts'

type Accent = Pick<ThemeColors, 'accent' | 'accentText' | 'onAccent'> &
  Partial<Pick<ThemeColors, 'red' | 'amber' | 'brown'>>

const onLight = (name: string, accent: Accent, back = logoOnLight.back): Theme => ({
  name: `Keiko ${name} Light`,
  mode: 'light',
  colors: { ...light, ...accent },
  decks: decksLight,
  drawingInvert: 0,
  dueReviews: light.muted,
  logo: { ...logoOnLight, back },
})

const onDark = (name: string, accent: Accent, back = logoOnLight.back): Theme => ({
  name: `Keiko ${name} Dark`,
  mode: 'dark',
  colors: { ...dark, ...accent },
  decks: decksDark(dark.surface),
  drawingInvert: 0.92,
  dueReviews: dark.muted,
  logo: { ...logoOnDark, back },
})

const black = {
  ...dark,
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

const white = '#FFFFFF'

export const keikoAccentThemes = {
  keikoAiLight: onLight(
    'Ai',
    { accent: '#1F4E79', accentText: '#1F4E79', onAccent: white },
    '#5E95C5',
  ),
  keikoAiDark: onDark(
    'Ai',
    { accent: '#2E6DA4', accentText: '#8DBDE6', onAccent: white },
    '#5E95C5',
  ),
  keikoOnandoLight: onLight(
    'Onando',
    {
      accent: '#0E6670',
      accentText: '#0E6670',
      onAccent: white,
    },
    '#49A1AA',
  ),
  keikoOnandoDark: onDark(
    'Onando',
    {
      accent: '#167782',
      accentText: '#7CCAD2',
      onAccent: white,
    },
    '#49A1AA',
  ),
  keikoEnjiLight: onLight(
    'Enji',
    {
      accent: '#96284A',
      accentText: '#96284A',
      onAccent: white,
    },
    '#D16F8B',
  ),
  keikoEnjiDark: onDark(
    'Enji',
    {
      accent: '#B23A5E',
      accentText: '#F0A3B7',
      onAccent: white,
    },
    '#D16F8B',
  ),
  keikoShuLight: onLight('Shu', {
    accent: '#C23B22',
    accentText: '#C23B22',
    onAccent: white,
    red: '#8C1D56',
    amber: '#A87400',
    brown: '#75621A',
  }),
  keikoShuDark: onDark('Shu', {
    accent: '#CC4429',
    accentText: '#F59A82',
    onAccent: white,
    red: '#E0609A',
    amber: '#E3B53C',
    brown: '#B5A45A',
  }),
  keikoSumiLight: onLight('Sumi', { accent: '#1A1A1F', accentText: '#1A1A1F', onAccent: white }),
  keikoSumiDark: {
    name: 'Keiko Sumi Dark',
    mode: 'dark',
    colors: { ...black, accent: '#ECECEF', accentText: '#ECECEF', onAccent: '#141417' },
    decks: decksDark(black.surface),
    drawingInvert: 0.96,
    dueReviews: black.muted,
    logo: logoOnDark,
  },
  keikoFujiLight: onLight(
    'Fuji',
    {
      accent: '#5847C2',
      accentText: '#5847C2',
      onAccent: white,
    },
    '#8A7BE4',
  ),
  keikoFujiDark: onDark(
    'Fuji',
    {
      accent: '#6553D6',
      accentText: '#AEA2F2',
      onAccent: white,
    },
    '#8A7BE4',
  ),
} satisfies Record<string, Theme>
