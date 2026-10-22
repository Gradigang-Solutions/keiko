import { useEffect, useState } from 'react'
import { whenReadsSettle } from '@/shared/lib/readsSettle'
import { Rebuilding } from './Rebuilding'

const SETTLE_MS = 1500
let firstShown = false

// The splash stays until the first screen's reads answer (or a moment at most), so the screen
// appears whole, not its frame first and its content after.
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
