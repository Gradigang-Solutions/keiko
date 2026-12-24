import { themeFromPalette } from '../palette.ts'
import type { Theme, ThemeMode } from '../theme.ts'

const light = {
  bg: 'system_neutral1_10',
  subAlt: 'system_neutral1_50',
  text: 'system_neutral1_900',
  sub: 'system_neutral2_500',
  main: 'system_accent1_600',
} as const

const dark = {
  bg: 'system_neutral1_900',
  subAlt: 'system_neutral1_800',
  text: 'system_neutral1_100',
  sub: 'system_neutral2_400',
  main: 'system_accent1_200',
} as const

const errors: Record<ThemeMode, string> = { light: '#ba1a1a', dark: '#ffb4ab' }

export const systemPapers = { systemLight: light.bg, systemDark: dark.bg }

export const systemColorNames = [...Object.values(light), ...Object.values(dark)]

export type SystemColors = Record<(typeof systemColorNames)[number], string>

export type SystemThemeId = keyof typeof systemPapers

export function systemThemesFrom(colors: SystemColors): Record<SystemThemeId, Theme> {
  const theme = (mode: ThemeMode) => {
    const { bg, subAlt, text, sub, main } = mode === 'light' ? light : dark
    return themeFromPalette({
      name: 'System',
      bg: colors[bg],
      subAlt: colors[subAlt],
      text: colors[text],
      sub: colors[sub],
      main: colors[main],
      error: errors[mode],
    })
  }
  return { systemLight: theme('light'), systemDark: theme('dark') }
}
