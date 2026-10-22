import type { RebuildProgress } from '@keiko/core'
import { useEffect, useState } from 'react'
import type { WebDevice } from '@/shared/lib/device/types'
import { onStartProgress, starting } from './boot'
import { OpenElsewhere } from './tabLock'

export function useStartedDevice() {
  const [device, setDevice] = useState<WebDevice | null>(null)
  const [progress, setProgress] = useState<RebuildProgress | null>(null)
  const [failure, setFailure] = useState<unknown>(null)

  useEffect(() => {
    let live = true
    const stopProgress = onStartProgress(setProgress)
    starting
      .then((started) => live && setDevice(started))
      .catch((error: unknown) => {
        if (!(error instanceof OpenElsewhere)) console.error(error)
        if (live) setFailure(error)
      })
    return () => {
      live = false
      stopProgress()
    }
  }, [])

  useEffect(() => {
    if (device && import.meta.env.DEV) Object.assign(globalThis, { keiko: device })
  }, [device])

  return { device, progress, failure }
}
