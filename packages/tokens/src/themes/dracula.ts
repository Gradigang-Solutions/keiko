import { deckColorsFrom, type Theme } from '../theme.ts'

/**
 * Dracula and Alucard, its light variant.
 *
 * From its authors' palette (draculatheme.com/spec): the background is the paper, the theme's
 * raised tones the surfaces, its foreground and comment tones the inks, its accent the accent,
 * its orange, green, red and yellow the status colours, its palette the deck colours. Its
 * colours are kept as they are, but a text colour reading under 3:1 on the paper or the
 * surfaces, moved toward white or black until it does; tones between two of its own are mixed
 * from them.
 */
export const draculaThemes = {
  dracula: {
    name: 'Dracula',
    mode: 'dark',
    colors: {
      paper: '#282A36',
      sidebar: '#21222C',
      surface: '#343746',
      reviewCard: '#343746',
      pane: '#2E303E',
      line: '#44475A',
      lineSoft: '#3D4051',
      ink1: '#F8F8F2',
      ink2: '#CECFCC',
      ink3: '#AFB0B0',
      ink4: '#7280AD',
      muted: '#6272A4',
      accent: '#BD93F9',
      accentText: '#BD93F9',
      onAccent: '#282A36',
      amber: '#FFB86C',
      green: '#50FA7B',
      red: '#FF5555',
      onRed: '#282A36',
      brown: '#F1FA8C',
      warnTint: '#544C4C',
      okTint: '#38564E',
    },
    decks: deckColorsFrom(
      'dark',
      { surface: '#343746', ink1: '#F8F8F2' },
      {
        terracotta: '#FFB86C',
        amber: '#F1FA8C',
        green: '#50FA7B',
        teal: '#8BE9FD',
        blue: '#6272A4',
        violet: '#BD93F9',
        purple: '#FF79C6',
        rose: '#FF6E6E',
        grey: '#909194',
      },
    ),
    drawingInvert: 0.82,
  },
  alucard: {
    name: 'Alucard',
    mode: 'light',
    colors: {
      paper: '#FFFBEB',
      sidebar: '#ECE9DF',
      surface: '#FFFDF7',
      reviewCard: '#FFFDF7',
      pane: '#F6F2E5',
      line: '#DEDCCF',
      lineSoft: '#EDEBE1',
      ink1: '#1F1F1F',
      ink2: '#4C4B48',
      ink3: '#6D6C66',
      ink4: '#6C664B',
      muted: '#BCBAB3',
      accent: '#644AC9',
      accentText: '#644AC9',
      onAccent: '#FFFFFF',
      amber: '#A34D14',
      green: '#14710A',
      red: '#CB3A2A',
      onRed: '#FFFFFF',
      brown: '#846E15',
      warnTint: '#F2E4D7',
      okTint: '#DEE9D6',
    },
    decks: deckColorsFrom(
      'light',
      { surface: '#FFFDF7', ink1: '#1F1F1F' },
      {
        terracotta: '#A34D14',
        amber: '#846E15',
        green: '#14710A',
        teal: '#036A96',
        blue: '#047FB4',
        violet: '#644AC9',
        purple: '#A3144D',
        rose: '#BF185A',
        grey: '#6C664B',
      },
    ),
    drawingInvert: 0,
  },
} satisfies Record<string, Theme>
