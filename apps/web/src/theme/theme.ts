import { cssVariables, palettes, type AccentSetting, type ThemeName } from '@keiko/tokens'
import { createContext, useContext, useEffect, useState } from 'react'
import { usePreview } from '@/lib/preview'
import { useRead } from '@/lib/read'

const dark = () => window.matchMedia('(prefers-color-scheme: dark)')

/**
 * Sets the tokens' CSS variables on the page, the `dark` class shadcn's styles read, and the
 * colour the system's bars take around the app (its background).
 */
export function applyTheme(theme: ThemeName, accent: AccentSetting) {
  const root = document.documentElement
  for (const [name, value] of Object.entries(cssVariables(theme, accent))) {
    root.style.setProperty(name, value)
  }
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palettes[theme].paper)
}

/** Before the stores open: the system's theme, the default accent. */
export function applySystemTheme() {
  applyTheme(dark().matches ? 'dark' : 'light', 'fuji')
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
  const appearance = useRead(
    async ({ settings }) => ({
      theme: await settings.get('appearance.theme'),
      accent: await settings.get('appearance.accent'),
    }),
    [],
  )
  // The palette's preview, over what's stored.
  const previewTheme = usePreview('appearance.theme') as 'light' | 'dark' | 'system' | undefined
  const previewAccent = usePreview('appearance.accent') as AccentSetting | undefined
  const chosen = previewTheme ?? appearance?.theme ?? 'system'
  const theme: ThemeName = chosen === 'system' ? (systemDark ? 'dark' : 'light') : chosen
  useEffect(() => {
    if (appearance) applyTheme(theme, previewAccent ?? appearance.accent)
  }, [appearance, theme, previewAccent])
  return theme
}

/** The theme in use, for what draws differently in the dark (a card's night-mode styles). */
export const ThemeContext = createContext<ThemeName>('light')

export const useTheme = () => useContext(ThemeContext)
