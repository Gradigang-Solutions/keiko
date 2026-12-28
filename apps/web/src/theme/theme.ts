import {
  cssVariables,
  systemPapers,
  themeOf,
  themes,
  type SystemThemeId,
  type ThemeId,
  type ThemeMode,
} from '@keiko/tokens'
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { usePreview } from '@/shared/hooks/screen/usePreview'
import { shell } from '@/shared/lib/native/shell'
import {
  hasSystemColors,
  onSystemThemes,
  shownTheme,
  systemThemes,
} from '@/shared/lib/native/systemThemes'
import { tabIcon, withBuildLogo } from '@/shared/lib/screen/logo'
import { rememberedTheme, rememberSplash } from '@/shared/lib/screen/splash'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'

const dark = () => window.matchMedia('(prefers-color-scheme: dark)')

type ShownId = ThemeId | SystemThemeId

const isShown = (id: string): id is ShownId =>
  id in themes || (hasSystemColors && id in systemPapers)

// `color-scheme` and `theme-color` are what the browser's own interface reads (Android's navigation bar included).
function applyTheme(id: ShownId) {
  const theme = withBuildLogo(shownTheme(id))
  const root = document.documentElement
  for (const [name, value] of Object.entries(cssVariables(theme))) {
    root.style.setProperty(name, value)
  }
  root.classList.toggle('dark', theme.mode === 'dark')
  root.style.colorScheme = theme.mode
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme.mode)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.colors.paper)
  document.querySelector('link[rel="icon"]')?.setAttribute('href', tabIcon(theme))
  void shell()
    ?.setTheme({ id, paper: theme.colors.paper, dark: theme.mode === 'dark' })
    .catch(console.error)
}

// Before the stores open: the splash's theme, else the system's.
export function applySystemTheme() {
  const last = rememberedTheme()
  applyTheme(last && isShown(last) ? last : dark().matches ? 'keikoDark' : 'keikoLight')
}

function useSystemDark() {
  const [systemDark, setSystemDark] = useState(() => dark().matches)
  useEffect(() => {
    const query = dark()
    const onChange = () => setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return systemDark
}

export function useChosenThemes(): { theme: ThemeId; light: ThemeId; dark: ThemeId } | undefined {
  const systemDark = useSystemDark()
  const stored = useSettingValue('appearance.theme')
  const storedLight = useSettingValue('appearance.lightTheme')
  const storedDark = useSettingValue('appearance.darkTheme')
  const chosen = (usePreview('appearance.theme') as typeof stored | undefined) ?? stored
  const light = (usePreview('appearance.lightTheme') as ThemeId | undefined) ?? storedLight
  const darkTheme = (usePreview('appearance.darkTheme') as ThemeId | undefined) ?? storedDark
  if (chosen === undefined || light === undefined || darkTheme === undefined) return undefined
  if (chosen === 'system') return { theme: systemDark ? darkTheme : light, light, dark: darkTheme }
  const mode = themeOf(chosen).mode
  return {
    theme: chosen,
    light: mode === 'light' ? chosen : light,
    dark: mode === 'dark' ? chosen : darkTheme,
  }
}

export function useSystemColors(): boolean {
  const stored = useSettingValue('appearance.systemColors')
  const preview = usePreview('appearance.systemColors') as boolean | undefined
  return hasSystemColors && (preview ?? stored ?? false)
}

export function useShownThemes(): Record<'theme' | ThemeMode, ShownId> | undefined {
  const chosen = useChosenThemes()
  const systemColors = useSystemColors()
  // Drawn again when the wallpaper's colours change: the ids stay the same.
  useSyncExternalStore(onSystemThemes, systemThemes)
  if (!chosen || !systemColors) return chosen
  const theme = themeOf(chosen.theme).mode === 'dark' ? 'systemDark' : 'systemLight'
  return { theme, light: 'systemLight', dark: 'systemDark' }
}

export function useThemeFromSettings(): ThemeMode {
  const chosen = useShownThemes()
  const id = chosen?.theme
  const shown = shownTheme(id ?? rememberedTheme() ?? '')
  useEffect(() => {
    if (id === undefined) return
    applyTheme(id)
    const theme = withBuildLogo(shown)
    const logo = Object.entries(cssVariables(theme)).filter(([name]) => name.startsWith('--logo-'))
    rememberSplash({
      paper: theme.colors.paper,
      system: id in systemPapers ? systemPapers[id as SystemThemeId] : null,
      dark: theme.mode === 'dark',
      theme: id,
      logo: Object.fromEntries(logo),
    })
  }, [id, shown])
  return shown.mode
}

export const ThemeContext = createContext<ThemeMode>('light')

export const useTheme = () => useContext(ThemeContext)
