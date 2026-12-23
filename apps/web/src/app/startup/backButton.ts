import { pressBack, runBack } from '@/shared/lib/native/back'
import { shell } from '@/shared/lib/native/shell'
import { OPEN_WINDOW } from '@/shared/lib/screen/openWork'
import type { AppRouter } from '../router/createAppRouter'

let listening = false

export function listenForBack(router: AppRouter, home: () => void): void {
  const app = shell()
  if (!app || listening) return
  listening = true
  app.addListener('back', () =>
    pressBack(OPEN_WINDOW, () => {
      if (runBack()) return
      if (router.state.location.pathname === '/') void app.leave().catch(console.error)
      else if (router.history.canGoBack()) router.history.back()
      else home()
    }),
  )
}
