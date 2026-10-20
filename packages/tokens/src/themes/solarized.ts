import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * Solarized Light and Solarized Dark.
 *
 * From its authors' palette (ethanschoonover.com/solarized): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const solarizedThemes = {
  solarizedLight: {
    name: 'Solarized Light',
    mode: 'light',
    colors: {
      paper: '#FDF6E3',
      sidebar: '#EEE8D5',
      surface: '#FEFBF4',
      reviewCard: '#FEFBF4',
      pane: '#F6EFDC',
      line: '#CECFC3',
      lineSoft: '#E4E3D9',
      ink1: '#586E75',
      ink2: '#657B83',
      ink3: '#73868C',
      ink4: '#849191',
      muted: '#93A1A1',
      accent: '#268BD2',
      accentText: '#268BD2',
      onAccent: '#FFFFFF',
      amber: '#CB4B16',
      green: '#829600',
      red: '#DC322F',
      onRed: '#FFFFFF',
      brown: '#B18600',
      warnTint: '#F7E2D5',
      okTint: '#EDEDD2',
    },
    decks: deckColorsFrom(
      'light',
      { surface: '#FEFBF4', ink1: '#586E75' },
      {
        terracotta: '#CB4B16',
        amber: '#B58900',
        green: '#859900',
        teal: '#2AA198',
        blue: '#268BD2',
        violet: '#6C71C4',
        purple: '#D33682',
        rose: '#DC322F',
        grey: '#93A1A1',
      },
    ),
    drawingInvert: 0,
  },
  solarizedDark: {
    name: 'Solarized Dark',
    mode: 'dark',
    colors: {
      paper: '#002B36',
      sidebar: '#032F3B',
      surface: '#073642',
      reviewCard: '#073642',
      pane: '#04303C',
      line: '#234A54',
      lineSoft: '#16414C',
      ink1: '#93A1A1',
      ink2: '#839496',
      ink3: '#74878A',
      ink4: '#697D83',
      muted: '#586E75',
      accent: '#268BD2',
      accentText: '#268BD2',
      onAccent: '#002B36',
      amber: '#CE5624',
      green: '#859900',
      red: '#DE3E3B',
      onRed: '#FFFFFF',
      brown: '#B58900',
      warnTint: '#26393B',
      okTint: '#1B4637',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#073642', ink1: '#93A1A1' },
      {
        terracotta: '#CB4B16',
        amber: '#B58900',
        green: '#859900',
        teal: '#2AA198',
        blue: '#268BD2',
        violet: '#6C71C4',
        purple: '#D33682',
        rose: '#DC322F',
        grey: '#586E75',
      },
    ),
    drawingInvert: 0.87,
  },
} satisfies Record<string, Theme>
