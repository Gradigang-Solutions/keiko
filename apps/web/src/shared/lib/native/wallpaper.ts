import {
  systemColorNames,
  themeOf,
  wallpaperThemes,
  wallpaperThemesFrom,
  type SystemColors,
  type Theme,
} from '@keiko/tokens'

function systemColors(): SystemColors | null {
  const { KeikoSystemColors: found } = globalThis as { KeikoSystemColors?: Partial<SystemColors> }
  return found && systemColorNames.every((name) => found[name]) ? (found as SystemColors) : null
}

const colors = systemColors()
const made: Record<string, Theme> = colors ? wallpaperThemesFrom(colors) : {}

export const currentTheme = (id: string): Theme => made[id] ?? themeOf(id)

export const isOffered = (id: string) => id in made || !(id in wallpaperThemes)
