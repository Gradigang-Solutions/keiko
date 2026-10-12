import type { Route, UiService } from '@keiko/commands'
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { useKeyboard } from './shortcuts'
import { useThemeFromSettings } from './theme'
import { pathOf } from './routes'
import type { MessageKey } from '@keiko/i18n'
import { Placeholder } from './screens/Placeholder'
import { Sidebar } from './shell/Sidebar'
import { TopBar } from './shell/TopBar'

/** The sidebar and top bar around every screen. */
function Shell() {
  useThemeFromSettings()
  useKeyboard()
  return (
    <div className="flex h-screen overflow-hidden bg-paper">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <TopBar />
        <Outlet />
      </main>
    </div>
  )
}

const root = createRootRoute({ component: Shell })
const screen = (path: string, title: MessageKey, step: string) =>
  createRoute({
    getParentRoute: () => root,
    path,
    component: () => <Placeholder title={title} step={step} />,
  })

const tree = root.addChildren([
  screen('/', 'screen.home', 'W4'),
  screen('/decks', 'screen.decks', 'W5'),
  screen('/decks/$deckId', 'screen.deck', 'W5'),
  screen('/topics', 'screen.topics', 'W6'),
  screen('/topics/$topicId', 'screen.topic', 'W6'),
  screen('/materials/$materialId', 'screen.material', 'W6'),
  screen('/browse', 'screen.browse', 'W5'),
  screen('/stats', 'screen.stats', 'W7'),
  screen('/settings', 'screen.settings', 'W7'),
])

export function createAppRouter() {
  return createRouter({
    routeTree: tree,
    defaultNotFoundComponent: () => <Placeholder title="screen.notFound" />,
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

/** `nav.*` on the router: screens are URLs, and the browser's history is the history. */
export function routerUi(router: AppRouter): UiService {
  return {
    navigate(route: Route) {
      void router.navigate({ href: pathOf(route) })
    },
    canGoBack: () => router.history.canGoBack(),
    back: () => router.history.back(),
  }
}
