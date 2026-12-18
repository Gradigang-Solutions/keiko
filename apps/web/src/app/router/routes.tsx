import { createRootRoute, createRoute, Outlet, useParams } from '@tanstack/react-router'
import { useKeyboard } from '../shell/useKeyboard'
import { AdminPage } from '@/pages/admin/AdminPage'
import { BrowsePage } from '@/pages/browse/BrowsePage'
import { CaughtUpPage } from '@/pages/caughtUp/CaughtUpPage'
import { ChatPage } from '@/pages/chat/ChatPage'
import { DecksPage } from '@/pages/decks/DecksPage'
import { ReviewPage } from '@/pages/review/ReviewPage'
import { MaterialPage } from '@/pages/material/MaterialPage'
import { NoteTypePage } from '@/pages/noteType/NoteTypePage'
import { SettingsPage } from '@/pages/settings/SettingsPage'
import { TopicPage } from '@/pages/topic/TopicPage'
import { TopicsPage } from '@/pages/topics/TopicsPage'
import { HomePage } from '@/pages/home/HomePage'
import { MorePage } from '@/pages/more/MorePage'
import { StatsPage } from '@/pages/stats/StatsPage'
import { Shell } from '../shell/Shell'
import { Surfaces } from '../Surfaces'
import { browseSearch, caughtUpSearch, topicsSearch } from './searchParams'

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
  validateSearch: caughtUpSearch,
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

const admin = createRoute({ getParentRoute: () => shell, path: '/admin', component: AdminPage })
const adminTab = createRoute({ getParentRoute: () => admin, path: '$tab', component: () => null })

export const routeTree = root.addChildren([
  shell.addChildren([
    createRoute({ getParentRoute: () => shell, path: '/', component: HomePage }),
    createRoute({ getParentRoute: () => shell, path: '/more', component: MorePage }),
    decks.addChildren([deck]),
    createRoute({
      getParentRoute: () => shell,
      path: '/topics',
      validateSearch: topicsSearch,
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
      validateSearch: browseSearch,
      component: BrowsePage,
    }),
    createRoute({ getParentRoute: () => shell, path: '/stats', component: StatsPage }),
    createRoute({ getParentRoute: () => shell, path: '/ai', component: ChatPage }),
    createRoute({ getParentRoute: () => shell, path: '/ai/$chatId', component: ChatPage }),
    settings.addChildren([settingsSection]),
    admin.addChildren([adminTab]),
    createRoute({
      getParentRoute: () => shell,
      path: '/admin/accounts/$userId',
      component: AdminPage,
    }),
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
