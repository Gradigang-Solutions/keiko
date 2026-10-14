import { useEffect } from 'react'
import { usePreview } from '@/lib/preview'
import { useRead } from '@/lib/read'

/**
 * Keeps the page on the appearance settings besides theme and accent (`appearance.css`): the
 * card text's size (a step from −2 to +3, 10% each) and font, density, reduced motion.
 */
export function useAppearanceFromSettings() {
  const appearance = useRead(
    async ({ settings }) => ({
      size: await settings.get('appearance.cardTextSize'),
      font: await settings.get('appearance.cardFont'),
      density: await settings.get('appearance.density'),
      reduceMotion: await settings.get('appearance.reduceMotion'),
    }),
    [],
  )
  // The palette's preview, over what's stored.
  const previewFont = usePreview('appearance.cardFont') as 'serif' | 'sans' | undefined
  const previewDensity = usePreview('appearance.density') as 'comfortable' | 'compact' | undefined
  useEffect(() => {
    if (!appearance) return
    const root = document.documentElement
    root.style.setProperty('--card-scale', String(1 + appearance.size * 0.1))
    root.dataset['cardFont'] = previewFont ?? appearance.font
    root.dataset['density'] = previewDensity ?? appearance.density
    if (appearance.reduceMotion) root.dataset['reduceMotion'] = ''
    else delete root.dataset['reduceMotion']
  }, [appearance, previewFont, previewDensity])
}
