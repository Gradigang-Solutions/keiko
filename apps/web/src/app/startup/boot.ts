import type { RebuildProgress } from '@keiko/core'
import { act } from '@/shared/hooks/device/useUiAction'
import type { WebDevice } from '@/shared/lib/device'
import { viewsFor } from '@/shared/lib/screen/views'
import { CONNECT_PATH } from '@/features/account'
import { PREVIEW_PATH } from '@/pages/preview/lib/previewLink'
import { APP_SIGN_IN_PATH } from '@/shared/lib/native/signInLink'
import { keepInvite, takeSignUpRefusal } from '@/shared/lib/account/auth/invite'
import { startDevice } from '../device/startDevice'
import { createAppRouter, routerUi, type AppRouter } from '../router/createAppRouter'
import { finishBrowserReturn } from './browserReturn'
import { holdTab, OpenElsewhere } from './tabLock'

// Made once per page, outside React: StrictMode runs effects twice, and two starts would rebuild
// the same database at once. In development an edit here reloads the page: fast refresh can't swap
// a running router, and running this module again would start a second device.
interface Boot {
  router: AppRouter
  starting: Promise<WebDevice>
  progress: { now: RebuildProgress | null; listeners: Set<(progress: RebuildProgress) => void> }
}

keepInvite()
export const signingInApp = location.pathname === APP_SIGN_IN_PATH
export const signUpRefused = signingInApp ? null : takeSignUpRefusal()

// The connect page and a card preview open no library: Keiko may be open in another tab.
export const connecting = location.pathname === CONNECT_PATH
export const previewing = location.pathname === PREVIEW_PATH
const ownPage = connecting || signingInApp || previewing

function boot(): Boot {
  const router = createAppRouter()
  const progress: Boot['progress'] = { now: null, listeners: new Set() }
  const starting = ownPage
    ? new Promise<WebDevice>(() => {})
    : holdTab().then(async (mine) => {
        if (!mine) throw new OpenElsewhere()
        await finishBrowserReturn()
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
