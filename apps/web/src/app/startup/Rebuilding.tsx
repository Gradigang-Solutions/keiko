import type { RebuildProgress } from '@keiko/core'
import { useEffect, useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { rememberSplash, splashDelay } from '@/shared/lib/screen/splash'

// The same as the page's first frame, so nothing moves as one replaces the other.
export function Rebuilding({ progress }: { progress: RebuildProgress | null }) {
  const t = useT()
  const share = progress && progress.total > 0 ? progress.done / progress.total : 0
  const opening = t('startup.opening')
  // Once: changing it later would jump the logo.
  const [delay] = useState(splashDelay)
  useEffect(() => rememberSplash({ text: opening }), [opening])
  return (
    <div className="keiko-splash" role="status">
      <div className="keiko-splash-logo" style={{ animationDelay: delay }}>
        <i />
        <i />
        <i />
      </div>
      <p className="keiko-splash-text">{progress ? t('startup.rebuilding') : opening}</p>
      {progress && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          className="h-1 w-64 overflow-hidden rounded-full bg-line-soft"
        >
          <div
            className="h-full bg-brand transition-[width]"
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
    </div>
  )
}
