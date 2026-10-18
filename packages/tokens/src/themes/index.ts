import type { Theme, ThemeMode } from '../theme.ts'
import { catppuccinThemes } from './catppuccin.ts'
import { draculaThemes } from './dracula.ts'
import { githubThemes } from './github.ts'
import { oneDarkThemes } from './oneDark.ts'
import { solarizedThemes } from './solarized.ts'
import { gruvboxThemes } from './gruvbox.ts'
import { tokyoNightThemes } from './tokyoNight.ts'
import { nordThemes } from './nord.ts'
import { kanagawaThemes } from './kanagawa.ts'
import { everforestThemes } from './everforest.ts'
import { rosePineThemes } from './rosePine.ts'
import { keikoThemes } from './keiko.ts'
import { editorThemes } from './editors.ts'
import { monkeytypeThemes } from './monkeytype.ts'

/**
 * Every theme. A family is one file, of plain values or of palettes (`themeFromPalette`); adding
 * one is adding it here.
 */
export const themes = {
  ...keikoThemes,
  ...draculaThemes,
  ...catppuccinThemes,
  ...githubThemes,
  ...oneDarkThemes,
  ...solarizedThemes,
  ...gruvboxThemes,
  ...tokyoNightThemes,
  ...nordThemes,
  ...kanagawaThemes,
  ...everforestThemes,
  ...rosePineThemes,
  ...editorThemes,
  ...monkeytypeThemes,
} satisfies Record<string, Theme>

export type ThemeId = keyof typeof themes

/** In the order they're offered: Keiko's own, then the others by name. */
export const themeIds = (Object.keys(themes) as ThemeId[]).toSorted(
  (a, b) =>
    Number(b in keikoThemes) - Number(a in keikoThemes) ||
    (a in keikoThemes ? 0 : themes[a].name.localeCompare(themes[b].name, 'en')),
) as [ThemeId, ...ThemeId[]]

const idsOf = (mode: ThemeMode) => themeIds.filter((id) => themes[id].mode === mode)

/** The light themes and the dark ones: what Match system picks between. */
export const lightThemeIds = idsOf('light') as [ThemeId, ...ThemeId[]]
export const darkThemeIds = idsOf('dark') as [ThemeId, ...ThemeId[]]

/** The theme a setting names; Keiko Light for one that's no longer offered. */
export const themeOf = (id: string): Theme =>
  (themes as Record<string, Theme>)[id] ?? themes.keikoLight
