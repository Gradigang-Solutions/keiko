import { cssVariables, paletteOf, type AccentSetting, type ThemeName } from '@keiko/tokens'
import { createContext, useContext, useEffect, useState } from 'react'
import { usePreview } from '@/lib/preview'
import { rememberedDark, rememberSplash } from '@/lib/splash'
import { useSettingValue } from '@/lib/read'

const dark = () => window.matchMedia('(prefers-color-scheme: dark)')

/**
 * Sets the tokens' CSS variables on the page, the `dark` class shadcn's styles read, and what the
 * system's bars around the app follow: the page's colour scheme (the style and the `color-scheme`
 * meta, which the browser's own interface reads, Android's navigation bar included) and their
 * colour (`theme-color`, the app's background). `black`: the dark theme on black (`pure-black`).
 */
export function applyTheme(theme: ThemeName, accent: AccentSetting, black = false) {
  const root = document.documentElement
  for (const [name, value] of Object.entries(cssVariables(theme, accent, black))) {
    root.style.setProperty(name, value)
  }
  root.classList.toggle('dark', theme === 'dark')
  root.classList.toggle('pure-black', theme === 'dark' && black)
  root.style.colorScheme = theme
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', paletteOf(theme, black).paper)
}

/**
 * Before the stores open: the theme the app was last on (the splash's), else the system's, with
 * the default accent.
 */
export function applySystemTheme() {
  applyTheme((rememberedDark() ?? dark().matches) ? 'dark' : 'light', 'fuji')
}

/**
 * Keeps the page on the theme and accent the settings choose (`system` follows the system);
 * the theme in use.
 */
export function useThemeFromSettings(): ThemeName {
  const [systemDark, setSystemDark] = useState(() => dark().matches)
  useEffect(() => {
    const query = dark()
    const onChange = () => setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  const stored = useSettingValue('appearance.theme')
  const accent = useSettingValue('appearance.accent')
  const storedBlack = useSettingValue('appearance.pureBlack')
  // The palette's preview, over what's stored.
  const previewTheme = usePreview('appearance.theme') as 'light' | 'dark' | 'system' | undefined
  const previewAccent = usePreview('appearance.accent') as AccentSetting | undefined
  const black =
    ((usePreview('appearance.pureBlack') as boolean | undefined) ?? storedBlack) === true
  const chosen = previewTheme ?? stored ?? 'system'
  const theme: ThemeName = chosen === 'system' ? (systemDark ? 'dark' : 'light') : chosen
  // Applied once the settings are read (not with the defaults first), and again as they change.
  const shown = previewAccent ?? accent
  useEffect(() => {
    if (shown === undefined) return
    applyTheme(theme, shown, black)
    rememberSplash({ paper: paletteOf(theme, black).paper, dark: theme === 'dark' })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- by value: a custom accent is an object
  }, [theme, JSON.stringify(shown), black])
  return theme
}

/** The theme in use, for what draws differently in the dark (a card's night-mode styles). */
export const ThemeContext = createContext<ThemeName>('light')

export const useTheme = () => useContext(ThemeContext)
