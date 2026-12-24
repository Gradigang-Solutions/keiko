import {
  systemColorNames,
  systemThemesFrom,
  themeOf,
  type SystemColors,
  type Theme,
} from '@keiko/tokens'

function systemColors(): SystemColors | null {
  const { KeikoSystemColors: found } = globalThis as { KeikoSystemColors?: Partial<SystemColors> }
  return found && systemColorNames.every((name) => found[name]) ? (found as SystemColors) : null
}

const colors = systemColors()
const made: Record<string, Theme> = colors ? systemThemesFrom(colors) : {}

export const hasSystemColors = colors !== null

export const shownTheme = (id: string): Theme => made[id] ?? themeOf(id)
