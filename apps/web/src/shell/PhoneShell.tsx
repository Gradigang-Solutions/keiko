import { cn } from 'cn'
import { Home, Layers, Menu, Plus, Tags } from 'lucide-react'
import { Outlet, useLocation, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useDevice } from '../deviceContext'
import { useFormat } from '../format'
import { useT } from '../language'
import { useMinute, useQuery } from '../read'
import { AccountStatus } from './AccountStatus'

/** Cards due today across all decks: the Home tab's and the sidebar's Review badge. */
export function useDueToday(): number | undefined {
  return useQuery('review.queue.get', {}, [useMinute()])?.total
}

/** The screens More lists: More's tab is current on them too. */
const underMore = ['/more', '/browse', '/stats', '/settings']

/**
 * The app at phone width (01 §7): a slim bar with New card and the account, the screen (which
 * shows its own large title), and the tab bar. Search comes with its screen (W8), Ask AI with
 * `packages/ai`.
 */
export function PhoneShell() {
  const t = useT()
  const { bus } = useDevice()
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper pt-[env(safe-area-inset-top)]">
      <header className="flex h-11 shrink-0 items-center justify-end gap-3 px-4">
        <button
          type="button"
          aria-label={t('shell.newCard')}
          className="flex size-8 items-center justify-center rounded-full text-brand-text hover:bg-pane"
          onClick={() => void bus.execute('ui.newCard.open').catch(console.error)}
        >
          <Plus className="size-5" />
        </button>
        <AccountStatus variant="avatar" />
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <Outlet />
      </main>
      <TabBar />
    </div>
  )
}

function TabBar() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const router = useRouter()
  const { pathname } = useLocation()
  const due = useDueToday()
  const tabs: { label: string; icon: ReactNode; path: string; run: () => void; badge?: number }[] =
    [
      {
        label: t('screen.home'),
        icon: <Home />,
        path: '/',
        run: () => void bus.execute('nav.home.open').catch(console.error),
        ...(due ? { badge: due } : {}),
      },
      {
        label: t('screen.decks'),
        icon: <Layers />,
        path: '/decks',
        run: () => void bus.execute('nav.decks.open').catch(console.error),
      },
      {
        label: t('screen.topics'),
        icon: <Tags />,
        path: '/topics',
        run: () => void bus.execute('nav.topics.open').catch(console.error),
      },
      {
        label: t('shell.more'),
        icon: <Menu />,
        path: '/more',
        run: () => void router.navigate({ href: '/more' }),
      },
    ]
  const current = (path: string) =>
    path === '/'
      ? pathname === '/'
      : path === '/more'
        ? underMore.some((p) => pathname === p || pathname.startsWith(`${p}/`))
        : pathname === path || pathname.startsWith(`${path}/`)
  return (
    <nav
      aria-label={t('shell.primaryNav')}
      className="flex shrink-0 justify-around border-t border-line bg-surface pt-1.5 pb-[max(env(safe-area-inset-bottom),0.5rem)]"
    >
      {tabs.map((tab) => (
        <a
          key={tab.path}
          href={tab.path}
          aria-current={current(tab.path) ? 'page' : undefined}
          className={cn(
            'relative flex min-w-16 flex-col items-center gap-0.5 px-2 text-[10.5px] [&_svg]:size-[22px]',
            current(tab.path) ? 'text-brand-text' : 'text-ink-4',
          )}
          onClick={(event) => {
            event.preventDefault()
            tab.run()
          }}
        >
          {tab.icon}
          {tab.label}
          {tab.badge !== undefined && (
            <span className="absolute -top-1 start-1/2 ms-2 rounded-full bg-brand px-1.5 font-mono text-[10px] leading-4 text-white">
              {format.number(tab.badge)}
            </span>
          )}
        </a>
      ))}
    </nav>
  )
}
