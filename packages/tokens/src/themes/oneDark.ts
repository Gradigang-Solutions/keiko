import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * One Dark (One Dark Pro) and One Light (Atom One Light).
 *
 * From its authors' palette (github.com/Binaryify/OneDark-Pro, github.com/akamud/vscode-theme-onelight): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const oneDarkThemes = {
  oneDark: {
    name: 'One Dark',
    mode: 'dark',
    colors: {
      paper: '#282C34',
      sidebar: '#21252B',
      surface: '#2C313C',
      reviewCard: '#2C313C',
      pane: '#2A2E38',
      line: '#3E4452',
      lineSoft: '#363B48',
      ink1: '#ABB2BF',
      ink2: '#979EAA',
      ink3: '#848A95',
      ink4: '#7F848E',
      muted: '#5C6370',
      accent: '#61AFEF',
      accentText: '#61AFEF',
      onAccent: '#282C34',
      amber: '#D19A66',
      green: '#98C379',
      red: '#E06C75',
      onRed: '#282C34',
      brown: '#E5C07B',
      warnTint: '#464243',
      okTint: '#3D4846',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#2C313C', ink1: '#ABB2BF' },
      {
        terracotta: '#D19A66',
        amber: '#E5C07B',
        green: '#98C379',
        teal: '#56B6C2',
        blue: '#61AFEF',
        violet: '#9494E6',
        purple: '#C678DD',
        rose: '#E06C75',
        grey: '#7F848E',
      },
    ),
    drawingInvert: 0.82,
  },
  oneLight: {
    name: 'One Light',
    mode: 'light',
    colors: {
      paper: '#FAFAFA',
      sidebar: '#EAEAEB',
      surface: '#FFFFFF',
      reviewCard: '#FFFFFF',
      pane: '#F2F2F2',
      line: '#DBDBDC',
      lineSoft: '#EBEBEC',
      ink1: '#383A42',
      ink2: '#5F6067',
      ink3: '#696C77',
      ink4: '#909196',
      muted: '#9D9D9F',
      accent: '#4078F2',
      accentText: '#4078F2',
      onAccent: '#FFFFFF',
      amber: '#C18401',
      green: '#50A14F',
      red: '#E45649',
      onRed: '#FFFFFF',
      brown: '#986801',
      warnTint: '#F6EEDB',
      okTint: '#E6F2E6',
    },
    decks: deckColorsFrom(
      'light',
      { surface: '#FFFFFF', ink1: '#383A42' },
      {
        terracotta: '#E45649',
        amber: '#C18401',
        green: '#50A14F',
        teal: '#0184BC',
        blue: '#4078F2',
        violet: '#526FFF',
        purple: '#A626A4',
        rose: '#CA1243',
        grey: '#A0A1A7',
      },
    ),
    drawingInvert: 0,
  },
} satisfies Record<string, Theme>
