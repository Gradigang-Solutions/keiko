import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * Gruvbox Light and Gruvbox Dark, medium contrast.
 *
 * From its authors' palette (github.com/morhetz/gruvbox): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const gruvboxThemes = {
  gruvboxLight: {
    name: 'Gruvbox Light',
    mode: 'light',
    colors: {
      paper: '#FBF1C7',
      sidebar: '#F2E5BC',
      surface: '#F9F5D7',
      reviewCard: '#F9F5D7',
      pane: '#F6EBC2',
      line: '#EBDBB2',
      lineSoft: '#F1E7C3',
      ink1: '#3C3836',
      ink2: '#504945',
      ink3: '#665C54',
      ink4: '#7C6F64',
      muted: '#A89984',
      accent: '#076678',
      accentText: '#076678',
      onAccent: '#FFFFFF',
      amber: '#AF3A03',
      green: '#79740E',
      red: '#9D0006',
      onRed: '#FFFFFF',
      brown: '#B57614',
      warnTint: '#EFDBB9',
      okTint: '#E7E3BB',
    },
    decks: deckColorsFrom(
      'light',
      { surface: '#F9F5D7', ink1: '#3C3836' },
      {
        terracotta: '#AF3A03',
        amber: '#B57614',
        green: '#79740E',
        teal: '#427B58',
        blue: '#076678',
        violet: '#458588',
        purple: '#8F3F71',
        rose: '#CC241D',
        grey: '#928374',
      },
    ),
    drawingInvert: 0,
  },
  gruvboxDark: {
    name: 'Gruvbox Dark',
    mode: 'dark',
    colors: {
      paper: '#282828',
      sidebar: '#1D2021',
      surface: '#32302F',
      reviewCard: '#32302F',
      pane: '#2D2C2C',
      line: '#3C3836',
      lineSoft: '#383433',
      ink1: '#EBDBB2',
      ink2: '#D5C4A1',
      ink3: '#BDAE93',
      ink4: '#A89984',
      muted: '#7C6F64',
      accent: '#83A598',
      accentText: '#83A598',
      onAccent: '#282828',
      amber: '#FE8019',
      green: '#B8BB26',
      red: '#FB4934',
      onRed: '#282828',
      brown: '#FABD2F',
      warnTint: '#533D2B',
      okTint: '#47462E',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#32302F', ink1: '#EBDBB2' },
      {
        terracotta: '#FE8019',
        amber: '#FABD2F',
        green: '#B8BB26',
        teal: '#8EC07C',
        blue: '#83A598',
        violet: '#458588',
        purple: '#D3869B',
        rose: '#CC241D',
        grey: '#928374',
      },
    ),
    drawingInvert: 0.84,
  },
} satisfies Record<string, Theme>
