import {
  systemColorNames,
  systemThemesFrom,
  themeOf,
  type SystemColors,
  type Theme,
} from '@keiko/tokens'
import { shell } from './shell'

type Found = Partial<Record<string, string>> | undefined

const themesFrom = (found: Found): Record<string, Theme> | null =>
  found && systemColorNames.every((name) => found[name])
    ? systemThemesFrom(found as SystemColors)
    : null

const first = themesFrom((globalThis as { KeikoSystemColors?: Found }).KeikoSystemColors)
let made: Record<string, Theme> = first ?? {}
const listeners = new Set<() => void>()

export const hasSystemColors = first !== null

export const shownTheme = (id: string): Theme => made[id] ?? themeOf(id)

export const systemThemes = () => made

export function onSystemThemes(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Android takes new colours from the wallpaper while Keiko is open.
if (hasSystemColors) {
  shell()?.addListener('systemColors', (colors) => {
    made = themesFrom(colors) ?? made
    for (const listener of listeners) listener()
  })
}
