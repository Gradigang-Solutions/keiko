import type { Route, UiService } from '@keiko/commands'
import { createRouter } from '@tanstack/react-router'
import { pathOf } from '@/shared/lib/screen/pathOf'
import { NotFound } from '@/shared/ui/page/NotFound'
import { routeTree } from './routes'

export function createAppRouter() {
  return createRouter({
    routeTree,
    defaultNotFoundComponent: () => <NotFound title="screen.notFound" />,
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

export function routerUi(router: AppRouter): Pick<UiService, 'navigate' | 'canGoBack' | 'back'> {
  return {
    navigate(route: Route) {
      void router.navigate({ href: pathOf(route) })
    },
    canGoBack: () => router.history.canGoBack(),
    back: () => router.history.back(),
  }
}
