import { useEffect } from 'react'
import { usePreview } from '@/lib/preview'
import { useSettingValue } from '@/lib/read'

/**
 * Keeps the page on the appearance settings besides theme and accent (`appearance.css`): the
 * card text's size (a step from −2 to +3, 10% each) and font, density, reduced motion.
 */
export function useAppearanceFromSettings() {
  const size = useSettingValue('appearance.cardTextSize')
  const font = useSettingValue('appearance.cardFont')
  const density = useSettingValue('appearance.density')
  const reduceMotion = useSettingValue('appearance.reduceMotion')
  // The palette's preview, over what's stored.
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
