import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { useTheme } from '@/theme/theme'
import { devicePlatform, platformClasses, type Platform } from '@/shared/lib/cards/face/platform'
import { useImageKinds } from '@/shared/hooks/cards/face/useImageKinds'
import { useSoundButtons } from '@/shared/hooks/cards/face/useSoundButtons'

export function CardFace({
  html,
  scope,
  css,
  className,
  platform = devicePlatform,
  fill = false,
}: {
  html: string
  scope: string
  css: string
  className?: string
  platform?: Platform
  /** `.card` spans the column, so a note type can centre its content, as in Anki. */
  fill?: boolean
}) {
  const dark = useTheme() === 'dark'
  const [face, setFace] = useState<HTMLDivElement | null>(null)
  useSoundButtons(face)
  useImageKinds(face, html)
  return (
    <>
      {css && <style>{css}</style>}
      <div className={cn(scope, 'contain-paint', fill && 'flex flex-1 flex-col')}>
        <div
          ref={setFace}
          dir="auto"
          className={cn(
            'card-face card',
            platformClasses(platform),
            dark && 'nightMode night_mode',
            fill && 'flex-1',
            className,
          )}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </>
  )
}
