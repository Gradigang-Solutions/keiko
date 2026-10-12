import type { RebuildProgress } from '@keiko/core'
import { TooltipProvider } from '@keiko/ui-web/components/tooltip'
import { RouterProvider } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { startDevice, type WebDevice } from './device'
import { DeviceContext } from './deviceContext'
import { createAppRouter, routerUi } from './router'
import { Rebuilding } from './screens/Rebuilding'

const router = createAppRouter()

export function App() {
  const [device, setDevice] = useState<WebDevice | null>(null)
  const [progress, setProgress] = useState<RebuildProgress | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    startDevice({ ui: routerUi(router), onProgress: setProgress })
      .then(setDevice)
      .catch((error: unknown) => {
        console.error(error)
        setFailure(error instanceof Error ? error.message : String(error))
      })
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
