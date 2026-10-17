import { cssVariables, themeOf, themes, type ThemeId, type ThemeMode } from '@keiko/tokens'
import { createContext, useContext, useEffect, useState } from 'react'
import { usePreview } from '@/lib/preview'
import { rememberedTheme, rememberSplash } from '@/lib/splash'
import { useSettingValue } from '@/lib/read'

const dark = () => window.matchMedia('(prefers-color-scheme: dark)')

/**
 * Sets a theme's CSS variables on the page, the `dark` class shadcn's styles read, and what the
 * system's bars around the app follow: the page's colour scheme (the style and the `color-scheme`
 * meta, which the browser's own interface reads, Android's navigation bar included) and their
 * colour (`theme-color`, the app's background).
 */
export function applyTheme(id: ThemeId) {
  const theme = themeOf(id)
  const root = document.documentElement
  for (const [name, value] of Object.entries(cssVariables(theme))) {
    root.style.setProperty(name, value)
  }
  root.classList.toggle('dark', theme.mode === 'dark')
  root.style.colorScheme = theme.mode
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme.mode)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.colors.paper)
}

/** Before the stores open: the theme the app was last on (the splash's), else the system's. */
export function applySystemTheme() {
  const last = rememberedTheme()
  applyTheme(
    last && last in themes ? (last as ThemeId) : dark().matches ? 'keikoDark' : 'keikoLight',
  )
}

/** Whether the system is dark, as it changes. */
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

/**
 * The themes the settings choose, the palette's preview over what's stored: the one in use, and
 * the light and the dark one (a theme chosen outright stands for its own mode). Undefined until
 * the settings are read.
 */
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

/** Keeps the page on the theme the settings choose; the mode in use. */
export function useThemeFromSettings(): ThemeMode {
  const chosen = useChosenThemes()
  const id = chosen?.theme
  // Applied once the settings are read (not with the defaults first), and again as they change.
  useEffect(() => {
    if (id === undefined) return
    applyTheme(id)
    const theme = themeOf(id)
    rememberSplash({ paper: theme.colors.paper, dark: theme.mode === 'dark', theme: id })
  }, [id])
  return themeOf(id ?? rememberedTheme() ?? '').mode
}

/** The mode in use, for what draws differently in the dark (a card's night-mode styles). */
export const ThemeContext = createContext<ThemeMode>('light')

export const useTheme = () => useContext(ThemeContext)
