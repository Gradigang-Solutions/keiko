import type { Route, UiService } from '@keiko/commands'
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router'
import { useKeyboard } from './shortcuts'
import { useThemeFromSettings } from './theme'
import { pathOf } from './routes'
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
const screen = (path: string, title: string, step: string) =>
  createRoute({
    getParentRoute: () => root,
    path,
    component: () => <Placeholder title={title} step={step} />,
  })

const tree = root.addChildren([
  screen('/', 'Home', 'W4'),
  screen('/decks', 'Decks', 'W5'),
  screen('/decks/$deckId', 'Deck', 'W5'),
  screen('/topics', 'Topics', 'W6'),
  screen('/topics/$topicId', 'Topic', 'W6'),
  screen('/materials/$materialId', 'Material', 'W6'),
  screen('/browse', 'Browse', 'W5'),
  screen('/stats', 'Stats', 'W7'),
  screen('/settings', 'Settings', 'W7'),
])

export function createAppRouter() {
  return createRouter({
    routeTree: tree,
    defaultNotFoundComponent: () => <Placeholder title="Not found" step="no step" />,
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
