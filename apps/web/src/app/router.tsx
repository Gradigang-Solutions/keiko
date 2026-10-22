import type { Route, UiService } from '@keiko/commands'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useParams,
} from '@tanstack/react-router'
import { useKeyboard } from '@/lib/keys/useKeyboard'
import { pathOf } from '@/lib/screen/pathOf'
import { BrowsePage } from '@/pages/BrowsePage'
import { CaughtUpPage } from '@/pages/CaughtUpPage'
import { ChatPage } from '@/pages/ChatPage'
import { DecksPage } from '@/pages/DecksPage'
import { ReviewPage } from '@/pages/ReviewPage'
import { MaterialPage } from '@/pages/MaterialPage'
import { NoteTypePage } from '@/pages/NoteTypePage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TopicPage } from '@/pages/TopicPage'
import { TopicsPage } from '@/pages/TopicsPage'
import { HomePage } from '@/pages/HomePage'
import { MorePage } from '@/pages/MorePage'
import { Shell } from './shell/Shell'
import { Surfaces } from './surfaces'
import { NotFound } from '@/components/page/NotFound'
import { StatsPage } from '@/pages/StatsPage'

const root = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <Surfaces />
    </>
  ),
})
const shell = createRoute({ getParentRoute: () => root, id: 'shell', component: Shell })

// The review screens are outside the shell, so their layout mounts the keyboard itself.
const reviewLayout = createRoute({
  getParentRoute: () => root,
  id: 'review',
  component: function ReviewLayout() {
    useKeyboard()
    return <Outlet />
  },
})
const caughtUp = createRoute({
  getParentRoute: () => reviewLayout,
  path: '/review/caught-up',
  validateSearch: (search: Record<string, unknown>): { next?: number } =>
    Number.isFinite(Number(search['next'])) ? { next: Number(search['next']) } : {},
  component: CaughtUpPage,
})
const review = createRoute({
  getParentRoute: () => reviewLayout,
  path: '/review/$sessionId',
  component: function ReviewRoute() {
    const { sessionId } = review.useParams()
    return <ReviewPage key={sessionId} />
  },
})

// The deck is a child route: going between decks keeps the screen (its filter, its collapsed decks).
const decks = createRoute({
  getParentRoute: () => shell,
  path: '/decks',
  component: DecksPage,
})
const deck = createRoute({ getParentRoute: () => decks, path: '$deckId', component: () => null })

// A child route: changing section keeps the screen.
const settings = createRoute({
  getParentRoute: () => shell,
  path: '/settings',
  component: SettingsPage,
})
const settingsSection = createRoute({
  getParentRoute: () => settings,
  path: '$section',
  component: () => null,
})

const tree = root.addChildren([
  shell.addChildren([
    createRoute({ getParentRoute: () => shell, path: '/', component: HomePage }),
    createRoute({ getParentRoute: () => shell, path: '/more', component: MorePage }),
    decks.addChildren([deck]),
    createRoute({
      getParentRoute: () => shell,
      path: '/topics',
      validateSearch: (search: Record<string, unknown>): { deck?: string } =>
        typeof search['deck'] === 'string' ? { deck: search['deck'] } : {},
      component: TopicsPage,
    }),
    createRoute({
      getParentRoute: () => shell,
      path: '/topics/$topicId',
      component: function TopicRoute() {
        const { topicId } = useParams({ strict: false }) as { topicId: string }
        return <TopicPage key={topicId} />
      },
    }),
    createRoute({
      getParentRoute: () => shell,
      path: '/materials/$materialId',
      component: function MaterialRoute() {
        const { materialId } = useParams({ strict: false }) as { materialId: string }
        return <MaterialPage key={materialId} />
      },
    }),
    createRoute({
      getParentRoute: () => shell,
      path: '/browse',
      validateSearch: (search: Record<string, unknown>): { q?: string } =>
        typeof search['q'] === 'string' ? { q: search['q'] } : {},
      component: BrowsePage,
    }),
    createRoute({ getParentRoute: () => shell, path: '/stats', component: StatsPage }),
    createRoute({ getParentRoute: () => shell, path: '/ai', component: ChatPage }),
    createRoute({ getParentRoute: () => shell, path: '/ai/$chatId', component: ChatPage }),
    settings.addChildren([settingsSection]),
    createRoute({
      getParentRoute: () => shell,
      path: '/settings/noteTypes/$noteTypeId',
      component: function NoteTypeRoute() {
        const { noteTypeId } = useParams({ strict: false }) as { noteTypeId: string }
        return <NoteTypePage key={noteTypeId} />
      },
    }),
  ]),
  reviewLayout.addChildren([caughtUp, review]),
])

export function createAppRouter() {
  return createRouter({
    routeTree: tree,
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
