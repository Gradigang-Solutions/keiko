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
import { keikoAccentThemes } from './keikoAccents.ts'
import { editorThemes } from './editors.ts'
import { monkeytypeThemes } from './monkeytype.ts'
import { wallpaperThemes } from './wallpaper.ts'

export {
  systemColorNames,
  wallpaperPapers,
  wallpaperThemes,
  wallpaperThemesFrom,
  type SystemColors,
} from './wallpaper.ts'

const ownThemes = { ...wallpaperThemes, ...keikoThemes, ...keikoAccentThemes }

// A family is one file; adding one is adding it here.
export const themes = {
  ...ownThemes,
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

export const themeIds = (Object.keys(themes) as ThemeId[]).toSorted(
  (a, b) =>
    Number(b in ownThemes) - Number(a in ownThemes) ||
    (a in ownThemes ? 0 : themes[a].name.localeCompare(themes[b].name, 'en')),
) as [ThemeId, ...ThemeId[]]

const idsOf = (mode: ThemeMode) => themeIds.filter((id) => themes[id].mode === mode)

export const isKeikoTheme = (id: string) => Object.hasOwn(ownThemes, id)

/** What Match system picks between. */
export const lightThemeIds = idsOf('light') as [ThemeId, ...ThemeId[]]
export const darkThemeIds = idsOf('dark') as [ThemeId, ...ThemeId[]]

export const themeOf = (id: string): Theme =>
  (themes as Record<string, Theme>)[id] ?? themes.keikoLight
