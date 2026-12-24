import { themeOf } from '@keiko/tokens'
import { useT } from './useT'

export function useThemeName() {
  const t = useT()
  return (id: string) => {
    if (id === 'wallpaperLight') return t('settings.theme.wallpaperLight')
    if (id === 'wallpaperDark') return t('settings.theme.wallpaperDark')
    return themeOf(id).name
  }
}
