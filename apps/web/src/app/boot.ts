import { act } from '@/lib/actions'
import { setView } from '@/lib/views'
import type { RebuildProgress } from '@keiko/core'
import { startDevice, type WebDevice } from './device'
import { createAppRouter, routerUi, type AppRouter } from './router'

/**
 * The router and the device, made once per page, outside React: a component's effects can run
 * twice (StrictMode), and two starts would rebuild the same database at once.
 *
 * In development, an edit that reaches this module (the router, the shell, shortcuts) reloads
 * the page: fast refresh can't swap a running router, and running this module again would start
 * a second device. It keeps what it made (`import.meta.hot.data`) until the reload.
 */
interface Boot {
  router: AppRouter
  starting: Promise<WebDevice>
  progress: { now: RebuildProgress | null; listeners: Set<(progress: RebuildProgress) => void> }
  /** Who opens surfaces over the screen (`ui.syncSummary.open`): the running app. */
  surfaces: Set<(surface: 'syncSummary') => void>
}

/** Another tab runs Keiko (`takeOver` runs it here instead). */
export class OpenElsewhere extends Error {
  override name = 'OpenElsewhere'
}

const takeover = 'keiko:takeover'

/**
 * One tab at a time runs Keiko (a Web Lock held for the page's life): a rebase in one tab would
 * otherwise race another tab's changes, which its sync lock can't see. A tab another one took
 * over from reloads, and then finds Keiko open elsewhere.
 */
function holdTab(): Promise<boolean> {
  const locks = (navigator as { locks?: LockManager }).locks
  if (!locks) return Promise.resolve(true)
  const steal = sessionStorage.getItem(takeover) === '1'
  sessionStorage.removeItem(takeover)
  return new Promise((resolve) => {
    let held = false
    locks
      .request('keiko:app', steal ? { steal: true } : { ifAvailable: true }, (lock) => {
        if (!lock) return resolve(false)
        held = true
        resolve(true)
        // Held until the page goes, or another tab takes it.
        return new Promise<void>(() => {})
      })
      .catch(() => {
        // Taken over by another tab: reload, to find Keiko open there. Refused outright (some
        // embedded contexts): run without the lock, as where there are no Web Locks at all.
        if (held) location.reload()
        else resolve(true)
      })
  })
}

/** Runs Keiko in this tab: the other tab stops (it reloads, finding Keiko open here). */
export function takeOver() {
  sessionStorage.setItem(takeover, '1')
  location.reload()
}

function boot(): Boot {
  const router = createAppRouter()
  const progress: Boot['progress'] = { now: null, listeners: new Set() }
  const surfaces: Boot['surfaces'] = new Set()
  const starting = holdTab().then((mine) => {
    if (!mine) throw new OpenElsewhere()
    return startDevice({
      ui: {
        ...routerUi(router),
        open(surface) {
          for (const listener of surfaces) listener(surface)
        },
        setView,
        act,
      },
      onHistory: (listener) => void router.history.subscribe(listener),
      onProgress(step) {
        progress.now = step
        for (const listener of progress.listeners) listener(step)
      },
    })
  })
  return { router, starting, progress, surfaces }
}

const kept = import.meta.hot?.data['boot'] as Boot | undefined
if (kept) location.reload()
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

/** Opens surfaces over the screen when a `ui.*` command asks. */
export function onSurface(listener: (surface: 'syncSummary') => void): () => void {
  current.surfaces.add(listener)
  return () => current.surfaces.delete(listener)
}
