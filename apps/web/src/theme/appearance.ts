import { useEffect } from 'react'
import { usePreview } from '@/shared/hooks/screen/usePreview'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'

// The card text size is a step from −2 to +3, 10% each.
export function useAppearanceFromSettings() {
  const size = useSettingValue('appearance.cardTextSize')
  const font = useSettingValue('appearance.cardFont')
  const density = useSettingValue('appearance.density')
  const reduceMotion = useSettingValue('appearance.reduceMotion')
  const previewFont = usePreview('appearance.cardFont') as 'serif' | 'sans' | undefined
  const previewDensity = usePreview('appearance.density') as 'comfortable' | 'compact' | undefined
  useEffect(() => {
    // Applied once the settings are read, not with their defaults first.
    if (size === undefined || font === undefined || density === undefined) return
    const root = document.documentElement
    root.style.setProperty('--card-scale', String(1 + size * 0.1))
    root.dataset['cardFont'] = previewFont ?? font
    root.dataset['density'] = previewDensity ?? density
    if (reduceMotion) root.dataset['reduceMotion'] = ''
    else delete root.dataset['reduceMotion']
  }, [size, font, density, reduceMotion, previewFont, previewDensity])
}
