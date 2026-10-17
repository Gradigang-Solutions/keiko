import type { RebuildProgress } from '@keiko/core'
import { useEffect, useState } from 'react'
import { useT } from '@/lib/language'
import { whenReadsSettle } from '@/lib/read'
import { rememberSplash, spinnerDelay } from '@/lib/splash'

/**
 * The splash while the library opens (`lib/splash.ts`): the same as the page's first frame, so
 * nothing moves as one replaces the other. While an app update rebuilds the library's tables, it
 * says so, with how far it is.
 */
export function Rebuilding({ progress }: { progress: RebuildProgress | null }) {
  const t = useT()
  const share = progress && progress.total > 0 ? progress.done / progress.total : 0
  const opening = t('startup.opening')
  // Once: changing it later would jump the spinner.
  const [delay] = useState(spinnerDelay)
  useEffect(() => rememberSplash({ text: opening }), [opening])
  return (
    <div className="keiko-splash" role="status">
      <div className="keiko-splash-spinner" style={{ animationDelay: delay }} />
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

/** Longest the splash waits on the first screen's reads. */
const SETTLE_MS = 1500
/** The first screen of this page load has been shown: the splash doesn't cover a later one. */
let firstShown = false

/**
 * Over the first screen as it's drawn: the splash stays until the screen's reads have answered
 * (or a moment at most), so the screen appears whole, not its frame first and its content after.
 */
export function SplashUntilDrawn() {
  const [shown, setShown] = useState(!firstShown)
  useEffect(() => {
    if (!shown) return
    let live = true
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, SETTLE_MS))
    void Promise.race([whenReadsSettle(), timeout]).then(() => {
      firstShown = true
      if (live) setShown(false)
    })
    return () => {
      live = false
    }
  }, [shown])
  return shown ? <Rebuilding progress={null} /> : null
}
