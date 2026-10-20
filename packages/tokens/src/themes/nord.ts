import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * Nord (dark: Nord has no light variant of its own).
 *
 * From its authors' palette (nordtheme.com): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const nordThemes = {
  nord: {
    name: 'Nord',
    mode: 'dark',
    colors: {
      paper: '#2E3440',
      sidebar: '#333A47',
      surface: '#3B4252',
      reviewCard: '#3B4252',
      pane: '#343B49',
      line: '#434C5E',
      lineSoft: '#3F4859',
      ink1: '#ECEFF4',
      ink2: '#D8DEE9',
      ink3: '#AEB5C3',
      ink4: '#848EA2',
      muted: '#4C566A',
      accent: '#88C0D0',
      accentText: '#88C0D0',
      onAccent: '#2E3440',
      amber: '#D08770',
      green: '#A3BE8C',
      red: '#C8777F',
      onRed: '#FFFFFF',
      brown: '#EBCB8B',
      warnTint: '#534D57',
      okTint: '#4C565B',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#3B4252', ink1: '#ECEFF4' },
      {
        terracotta: '#D08770',
        amber: '#EBCB8B',
        green: '#A3BE8C',
        teal: '#8FBCBB',
        blue: '#81A1C1',
        violet: '#5E81AC',
        purple: '#B48EAD',
        rose: '#BF616A',
        grey: '#616E88',
      },
    ),
    drawingInvert: 0.79,
  },
} satisfies Record<string, Theme>
