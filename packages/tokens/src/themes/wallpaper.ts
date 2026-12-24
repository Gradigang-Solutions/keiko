import { themeFromPalette } from '../palette.ts'
import type { Theme, ThemeMode } from '../theme.ts'
import { keikoThemes } from './keiko.ts'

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
const names = { wallpaperLight: 'Wallpaper Light', wallpaperDark: 'Wallpaper Dark' }

export const wallpaperPapers = { wallpaperLight: light.bg, wallpaperDark: dark.bg }

export const systemColorNames = [...Object.values(light), ...Object.values(dark)]

export type SystemColors = Record<(typeof systemColorNames)[number], string>

type WallpaperThemes = Record<keyof typeof wallpaperPapers, Theme>

export function wallpaperThemesFrom(colors: SystemColors): WallpaperThemes {
  const theme = (name: string, mode: ThemeMode) => {
    const { bg, subAlt, text, sub, main } = mode === 'light' ? light : dark
    return themeFromPalette({
      name,
      bg: colors[bg],
      subAlt: colors[subAlt],
      text: colors[text],
      sub: colors[sub],
      main: colors[main],
      error: errors[mode],
    })
  }
  return {
    wallpaperLight: theme(names.wallpaperLight, 'light'),
    wallpaperDark: theme(names.wallpaperDark, 'dark'),
  }
}

export const wallpaperThemes: WallpaperThemes = {
  wallpaperLight: { ...keikoThemes.keikoLight, name: names.wallpaperLight },
  wallpaperDark: { ...keikoThemes.keikoDark, name: names.wallpaperDark },
}
