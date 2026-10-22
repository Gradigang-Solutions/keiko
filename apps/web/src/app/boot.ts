import { act } from '@/lib/device/uiActions'
import { viewsFor } from '@/lib/screen/views'
import type { RebuildProgress } from '@keiko/core'
import { CONNECT_PATH } from '@/features/account'
import { startDevice, type WebDevice } from './device'
import { createAppRouter, routerUi, type AppRouter } from './router'

// Made once per page, outside React: StrictMode runs effects twice, and two starts would rebuild
// the same database at once. In development an edit here reloads the page: fast refresh can't swap
// a running router, and running this module again would start a second device.
interface Boot {
  router: AppRouter
  starting: Promise<WebDevice>
  progress: { now: RebuildProgress | null; listeners: Set<(progress: RebuildProgress) => void> }
}

export class OpenElsewhere extends Error {
  override name = 'OpenElsewhere'
}

const takeover = 'keiko:takeover'

// One tab at a time (a Web Lock): a rebase in one tab would otherwise race another tab's changes,
// which its sync lock can't see.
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

export function takeOver() {
  sessionStorage.setItem(takeover, '1')
  location.reload()
}

// The connect page opens no library: it needs only the sessions, and Keiko may be open in another tab.
export const connecting = location.pathname === CONNECT_PATH

function boot(): Boot {
  const router = createAppRouter()
  const progress: Boot['progress'] = { now: null, listeners: new Set() }
  const starting = connecting
    ? new Promise<WebDevice>(() => {})
    : holdTab().then(async (mine) => {
        if (!mine) throw new OpenElsewhere()
        const device = await startDevice({
          ui: {
            ...routerUi(router),
            act,
          },
          onHistory: (listener) => void router.history.subscribe(listener),
          onProgress(step) {
            progress.now = step
            for (const listener of progress.listeners) listener(step)
          },
        })
        viewsFor(device.library.id)
        return device
      })
  return { router, starting, progress }
}

const kept = import.meta.hot?.data['boot'] as Boot | undefined
if (kept) location.reload()
const current = kept ?? boot()
if (import.meta.hot) import.meta.hot.data['boot'] = current

export const { router, starting } = current

export function onStartProgress(listener: (progress: RebuildProgress) => void): () => void {
  const { progress } = current
  if (progress.now) listener(progress.now)
  progress.listeners.add(listener)
  return () => progress.listeners.delete(listener)
}
