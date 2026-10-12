import type { RebuildProgress } from '@keiko/core'
import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { RouterProvider } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { onStartProgress, router, starting } from './boot'
import type { WebDevice } from './device'
import { DeviceContext } from './deviceContext'
import { LanguageFromSettings, LanguageProvider, useT } from './language'
import { Rebuilding } from './screens/Rebuilding'

export function App() {
  const [device, setDevice] = useState<WebDevice | null>(null)
  const [progress, setProgress] = useState<RebuildProgress | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    const stopProgress = onStartProgress(setProgress)
    starting
      .then((started) => live && setDevice(started))
      .catch((error: unknown) => {
        console.error(error)
        if (live) setFailure(error instanceof Error ? error.message : String(error))
      })
    return () => {
      live = false
      stopProgress()
    }
  }, [])

  // In development, the device from the console (`keiko.bus.execute(…)`), for trying things out.
  useEffect(() => {
    if (device && import.meta.env.DEV) Object.assign(globalThis, { keiko: device })
  }, [device])

  // Until the library opens, its language setting can't be read: the browser's languages.
  if (failure) {
    return (
      <LanguageProvider setting="system">
        <Failure message={failure} />
      </LanguageProvider>
    )
  }
  if (!device) {
    return (
      <LanguageProvider setting="system">
        <Rebuilding progress={progress} />
      </LanguageProvider>
    )
  }
  return (
    <DeviceContext.Provider value={device}>
      <LanguageFromSettings>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </LanguageFromSettings>
    </DeviceContext.Provider>
  )
}

function Failure({ message }: { message: string }) {
  const t = useT()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-paper">
      <p className="font-serif text-2xl">{t('startup.failed')}</p>
      <p className="text-ink-3">{message}</p>
    </div>
  )
}
