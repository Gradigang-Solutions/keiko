import type { RebuildProgress } from '@keiko/core'
import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { RouterProvider } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { startDevice, type WebDevice } from './device'
import { DeviceContext } from './deviceContext'
import { createAppRouter, routerUi } from './router'
import { Rebuilding } from './screens/Rebuilding'

const router = createAppRouter()

/**
 * The device starts once per page, outside React: a component's effects can run twice
 * (StrictMode), and two starts would rebuild the same database at once.
 */
let progressNow: RebuildProgress | null = null
const progressListeners = new Set<(progress: RebuildProgress) => void>()
const starting = startDevice({
  ui: routerUi(router),
  onProgress(progress) {
    progressNow = progress
    for (const listener of progressListeners) listener(progress)
  },
})

export function App() {
  const [device, setDevice] = useState<WebDevice | null>(null)
  const [progress, setProgress] = useState<RebuildProgress | null>(progressNow)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    progressListeners.add(setProgress)
    starting
      .then((started) => live && setDevice(started))
      .catch((error: unknown) => {
        console.error(error)
        if (live) setFailure(error instanceof Error ? error.message : String(error))
      })
    return () => {
      live = false
      progressListeners.delete(setProgress)
    }
  }, [])

  if (failure) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-paper">
        <p className="font-serif text-2xl">Keiko couldn’t open your library</p>
        <p className="text-ink-3">{failure}</p>
      </div>
    )
  }
  if (!device) return <Rebuilding progress={progress} />
  return (
    <DeviceContext.Provider value={device}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </DeviceContext.Provider>
  )
}
