import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * GitHub Light Default and GitHub Dark Default (its VS Code theme).
 *
 * From its authors' palette (github.com/primer/github-vscode-theme): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const githubThemes = {
  githubLight: {
    name: 'GitHub Light',
    mode: 'light',
    colors: {
      paper: '#FFFFFF',
      sidebar: '#F6F8FA',
      surface: '#FFFFFF',
      reviewCard: '#FFFFFF',
      pane: '#F6F8FA',
      line: '#D0D7DE',
      lineSoft: '#D8DEE4',
      ink1: '#1F2328',
      ink2: '#4C4F53',
      ink3: '#656D76',
      ink4: '#6E7781',
      muted: '#8C959F',
      accent: '#0969DA',
      accentText: '#0969DA',
      onAccent: '#FFFFFF',
      amber: '#BC4C00',
      green: '#1A7F37',
      red: '#CF222E',
      onRed: '#FFFFFF',
      brown: '#9A6700',
      warnTint: '#FFF1E5',
      okTint: '#DAFBE1',
    },
    decks: deckColorsFrom(
      'light',
      { surface: '#FFFFFF', ink1: '#1F2328' },
      {
        terracotta: '#BC4C00',
        amber: '#9A6700',
        green: '#1A7F37',
        teal: '#127488',
        blue: '#0969DA',
        violet: '#8250DF',
        purple: '#9A47BD',
        rose: '#BF3989',
        grey: '#6E7781',
      },
    ),
    drawingInvert: 0,
  },
  githubDark: {
    name: 'GitHub Dark',
    mode: 'dark',
    colors: {
      paper: '#0D1117',
      sidebar: '#010409',
      surface: '#161B22',
      reviewCard: '#161B22',
      pane: '#12161C',
      line: '#30363D',
      lineSoft: '#21262D',
      ink1: '#E6EDF3',
      ink2: '#BBC1C7',
      ink3: '#8B949E',
      ink4: '#7D8590',
      muted: '#6E7681',
      accent: '#1F6FEB',
      accentText: '#2F81F7',
      onAccent: '#FFFFFF',
      amber: '#DB6D28',
      green: '#3FB950',
      red: '#F85149',
      onRed: '#0D1117',
      brown: '#D29922',
      warnTint: '#362823',
      okTint: '#1D3429',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#161B22', ink1: '#E6EDF3' },
      {
        terracotta: '#DB6D28',
        amber: '#D29922',
        green: '#3FB950',
        teal: '#379DA4',
        blue: '#2F81F7',
        violet: '#A371F7',
        purple: '#B96BD5',
        rose: '#DB61A2',
        grey: '#6E7681',
      },
    ),
    drawingInvert: 0.93,
  },
} satisfies Record<string, Theme>
