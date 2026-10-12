import type { RebuildProgress } from '@keiko/core'
import { startDevice, type WebDevice } from './device'
import { createAppRouter, routerUi, type AppRouter } from './router'

/**
 * The router and the device, made once per page, outside React: a component's effects can run
 * twice (StrictMode), and two starts would rebuild the same database at once. In development, a
 * hot update that runs this module again reuses them (`import.meta.hot.data`), so an edit never
 * starts a second device; a change to the routes needs a page reload.
 */
interface Boot {
  router: AppRouter
  starting: Promise<WebDevice>
  progress: { now: RebuildProgress | null; listeners: Set<(progress: RebuildProgress) => void> }
}

function boot(): Boot {
  const router = createAppRouter()
  const progress: Boot['progress'] = { now: null, listeners: new Set() }
  const starting = startDevice({
    ui: routerUi(router),
    onProgress(step) {
      progress.now = step
      for (const listener of progress.listeners) listener(step)
    },
  })
  return { router, starting, progress }
}

const kept = import.meta.hot?.data['boot'] as Boot | undefined
const current = kept ?? boot()
if (import.meta.hot) import.meta.hot.data['boot'] = current

export const { router, starting } = current

/** The rebuild's progress so far, then each step, until the device has started. */
export function onStartProgress(listener: (progress: RebuildProgress) => void): () => void {
  const { progress } = current
  if (progress.now) listener(progress.now)
  progress.listeners.add(listener)
  return () => progress.listeners.delete(listener)
}
