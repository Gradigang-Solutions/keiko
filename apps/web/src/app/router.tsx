import { settingsSections, type Route, type SettingsSection, type UiService } from '@keiko/commands'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useParams,
  useSearch,
} from '@tanstack/react-router'
import { useKeyboard } from '@/lib/shortcuts'
import { useStartScreen } from './startScreen'
import { pathOf } from '@/lib/routes'
import { Browse } from '@/features/browse'
import { Decks } from '@/features/decks'
import { MaterialScreen } from '@/features/material'
import { Home } from '@/features/home'
import { Palette } from '@/features/palette'
import { usePhone } from '@/lib/phone'
import { usePersistentStorage } from './persist'
import { More, PhoneTopBar, Sidebar, TabBar, TopBar } from '@/features/shell'
import { cn } from 'cn'
import { Surfaces } from './surfaces'
import { CaughtUp, ReviewScreen } from '@/features/review'
import { Placeholder } from '@/components/Placeholder'
import { NoteTypeEditor, Settings } from '@/features/settings'
import { Stats } from '@/features/stats'
import { PhoneBarProvider } from '@/components/PhoneBar'
import { TopicPage, Topics } from '@/features/topics'
import { AskAi } from '@/features/ai'

/**
 * The sidebar and top bar around every screen; at phone width, the tab bar and the slim top bar
 * instead (W5b). One tree either way, so crossing the width (a phone turned) keeps the screen
 * and what's on it. The safe area's top and sides are kept clear (the status bar of an installed app, which the
 * app draws under; a notch in landscape). Past onboarding,
 * the library is worth keeping: the browser is asked not to clear it. The command palette is part
 * of it: Review, a focus mode, has none.
 */
function Shell() {
  usePersistentStorage()
  useKeyboard()
  useStartScreen()
  const phone = usePhone()
  // On wide screens the page doesn't bounce at its ends: a pane kept in place (a topic's tree)
  // would bounce with it while the sidebar stays still. A phone keeps its native bounce.
  const wide = 'min-w-0 overscroll-y-none'
  return (
    <PhoneBarProvider>
      <div
        className={cn(
          'flex h-dvh overflow-hidden bg-paper px-[max(env(safe-area-inset-left),env(safe-area-inset-right))] pt-[env(safe-area-inset-top)]',
          phone && 'flex-col',
        )}
      >
        {!phone && <Sidebar />}
        {phone && <PhoneTopBar />}
        <main className={cn('flex flex-1 flex-col overflow-y-auto', phone ? 'min-h-0' : wide)}>
          {!phone && <TopBar />}
          <Outlet />
        </main>
        {phone && <TabBar />}
        <Palette />
      </div>
    </PhoneBarProvider>
  )
}

const root = createRootRoute({
  component: () => (
    <>
      <Outlet />
      <Surfaces />
    </>
  ),
})
/** Every screen in the app shell; Review is a focus mode outside it. */
const shell = createRoute({ getParentRoute: () => root, id: 'shell', component: Shell })

const caughtUp = createRoute({
  getParentRoute: () => root,
  path: '/review/caught-up',
  validateSearch: (search: Record<string, unknown>): { next?: number } =>
    Number.isFinite(Number(search['next'])) ? { next: Number(search['next']) } : {},
  component: function CaughtUpRoute() {
    const { next } = caughtUp.useSearch()
    return <CaughtUp nextDueAt={next ?? null} />
  },
})
const review = createRoute({
  getParentRoute: () => root,
  path: '/review/$sessionId',
  component: function ReviewRoute() {
    const { sessionId } = review.useParams()
    return <ReviewScreen key={sessionId} sessionId={sessionId} />
  },
})

/**
 * Decks, with the deck shown as a child route: going from one deck to another, or back to the
 * list, keeps the screen (its filter, its collapsed decks).
 */
const decks = createRoute({
  getParentRoute: () => shell,
  path: '/decks',
  component: function DecksRoute() {
    const { deckId } = useParams({ strict: false }) as { deckId?: string }
    return <Decks deckId={deckId ?? null} />
  },
})
const deck = createRoute({ getParentRoute: () => decks, path: '$deckId', component: () => null })

/** Settings, with the section as a child route: changing section keeps the screen. */
const settings = createRoute({
  getParentRoute: () => shell,
  path: '/settings',
  component: function SettingsRoute() {
    const { section } = useParams({ strict: false }) as { section?: string }
    return (
      <Settings
        section={
          section && (settingsSections as readonly string[]).includes(section)
            ? (section as SettingsSection)
            : null
        }
      />
    )
  },
})
const settingsSection = createRoute({
  getParentRoute: () => settings,
  path: '$section',
  component: () => null,
})

const tree = root.addChildren([
  shell.addChildren([
    createRoute({ getParentRoute: () => shell, path: '/', component: Home }),
    createRoute({ getParentRoute: () => shell, path: '/more', component: More }),
    decks.addChildren([deck]),
    createRoute({
      getParentRoute: () => shell,
      path: '/topics',
      validateSearch: (search: Record<string, unknown>): { deck?: string } =>
        typeof search['deck'] === 'string' ? { deck: search['deck'] } : {},
      component: function TopicsRoute() {
        const search: { deck?: string } = useSearch({ strict: false })
        return <Topics {...(search.deck ? { deckId: search.deck } : {})} />
      },
    }),
    createRoute({
      getParentRoute: () => shell,
      path: '/topics/$topicId',
      component: function TopicRoute() {
        const { topicId } = useParams({ strict: false }) as { topicId: string }
        return <TopicPage key={topicId} topicId={topicId} />
      },
    }),
    createRoute({
      getParentRoute: () => shell,
      path: '/materials/$materialId',
      component: function MaterialRoute() {
        const { materialId } = useParams({ strict: false }) as { materialId: string }
        return <MaterialScreen key={materialId} materialId={materialId} />
      },
    }),
    createRoute({
      getParentRoute: () => shell,
      path: '/browse',
      validateSearch: (search: Record<string, unknown>): { q?: string } =>
        typeof search['q'] === 'string' ? { q: search['q'] } : {},
      component: function BrowseRoute() {
        const search: { q?: string } = useSearch({ strict: false })
        return <Browse initialQuery={search.q ?? ''} />
      },
    }),
    createRoute({ getParentRoute: () => shell, path: '/stats', component: Stats }),
    createRoute({ getParentRoute: () => shell, path: '/ai', component: () => <AskAi /> }),
    createRoute({
      getParentRoute: () => shell,
      path: '/ai/$chatId',
      component: function ChatRoute() {
        const { chatId } = useParams({ strict: false }) as { chatId: string }
        return <AskAi chatId={chatId} />
      },
    }),
    settings.addChildren([settingsSection]),
    createRoute({
      getParentRoute: () => shell,
      path: '/settings/noteTypes/$noteTypeId',
      component: function NoteTypeRoute() {
        const { noteTypeId } = useParams({ strict: false }) as { noteTypeId: string }
        return <NoteTypeEditor key={noteTypeId} noteTypeId={noteTypeId} />
      },
    }),
  ]),
  caughtUp,
  review,
])

export function createAppRouter() {
  return createRouter({
    routeTree: tree,
    defaultNotFoundComponent: () => <Placeholder title="screen.notFound" />,
  })
}

export type AppRouter = ReturnType<typeof createAppRouter>

/** `nav.*` on the router: screens are URLs, and the browser's history is the history. */
export function routerUi(router: AppRouter): Pick<UiService, 'navigate' | 'canGoBack' | 'back'> {
  return {
    navigate(route: Route) {
      void router.navigate({ href: pathOf(route) })
    },
    canGoBack: () => router.history.canGoBack(),
    back: () => router.history.back(),
  }
}
