import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * Everforest Dark and Everforest Light, medium background.
 *
 * From its authors' palette (github.com/sainnhe/everforest): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const everforestThemes = {
  everforestDark: {
    name: 'Everforest Dark',
    mode: 'dark',
    colors: {
      paper: '#2D353B',
      sidebar: '#232A2E',
      surface: '#343F44',
      reviewCard: '#343F44',
      pane: '#303A40',
      line: '#3D484D',
      lineSoft: '#394449',
      ink1: '#D3C6AA',
      ink2: '#B2A994',
      ink3: '#9DA9A0',
      ink4: '#859289',
      muted: '#7A8478',
      accent: '#7FBBB3',
      accentText: '#7FBBB3',
      onAccent: '#2D353B',
      amber: '#E69875',
      green: '#A7C080',
      red: '#E67E80',
      onRed: '#2D353B',
      brown: '#DBBC7F',
      warnTint: '#504D4C',
      okTint: '#46544E',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#343F44', ink1: '#D3C6AA' },
      {
        terracotta: '#E69875',
        amber: '#DBBC7F',
        green: '#A7C080',
        teal: '#83C092',
        blue: '#7FBBB3',
        violet: '#AAAAB4',
        purple: '#D699B6',
        rose: '#E67E80',
        grey: '#859289',
      },
    ),
    drawingInvert: 0.79,
  },
  everforestLight: {
    name: 'Everforest Light',
    mode: 'light',
    colors: {
      paper: '#FDF6E3',
      sidebar: '#EFEBD4',
      surface: '#FEFBF4',
      reviewCard: '#FEFBF4',
      pane: '#F6F0DC',
      line: '#E0DCC7',
      lineSoft: '#EEEADB',
      ink1: '#5C6A72',
      ink2: '#667279',
      ink3: '#829181',
      ink4: '#879285',
      muted: '#A6B0A0',
      accent: '#3A94C5',
      accentText: '#3A94C5',
      onAccent: '#FFFFFF',
      amber: '#DD7122',
      green: '#859701',
      red: '#F85552',
      onRed: '#FFFFFF',
      brown: '#B78300',
      warnTint: '#FDE9D7',
      okTint: '#EEEED2',
    },
    decks: deckColorsFrom(
      'light',
      { surface: '#FEFBF4', ink1: '#5C6A72' },
      {
        terracotta: '#F57D26',
        amber: '#DFA000',
        green: '#8DA101',
        teal: '#35A77C',
        blue: '#3A94C5',
        violet: '#8C7EC0',
        purple: '#DF69BA',
        rose: '#F85552',
        grey: '#939F91',
      },
    ),
    drawingInvert: 0,
  },
} satisfies Record<string, Theme>
