import { cn } from 'cn'
import { ArrowLeft, Home, Layers, Menu, Plus, Search, Sparkles, Tags } from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { usePhoneBar } from '@/components/PhoneBar'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery, useSettingValue } from '@/lib/read'
import { AccountStatus } from './AccountStatus'
import { usePendingCount } from '@/features/ai'

/** Cards due today across all decks: the Home tab's and the sidebar's Review badge. */
export function useDueToday(): number | undefined {
  return useQuery('review.queue.get', {}, [useMinute()])?.total
}

/** The screens More lists: More's tab is current on them too. */
const underMore = ['/more', '/browse', '/stats', '/settings']

/**
 * The phone's top bar (01 §7): search, New card and the account; each screen shows its own title.
 * A screen's way back takes its start, and its passing actions (a selection's) take the place of
 * the bar's own (`PhoneBar`).
 */
export function PhoneTopBar() {
  const { back, actions } = usePhoneBar()
  return (
    <header className="flex h-11 shrink-0 items-center gap-3 px-4">
      {back && (
        <button
          type="button"
          className="flex min-w-0 items-center gap-1 text-[15px] text-brand-text"
          onClick={back.onBack}
        >
          <ArrowLeft className="size-4 shrink-0 rtl:-scale-x-100" />
          <span dir="auto" className="truncate">
            {back.label}
          </span>
        </button>
      )}
      {actions ?? <BarActions />}
    </header>
  )
}

/** The bar's own actions, at its end: search, New card, the account. */
function BarActions() {
  const t = useT()
  const { bus } = useDevice()
  return (
    <div className="ms-auto flex shrink-0 items-center gap-3">
      <button
        type="button"
        aria-label={t('search.title')}
        className="flex size-8 items-center justify-center rounded-full text-ink-2 hover:bg-pane"
        onClick={() => void bus.execute('ui.search.open').catch(console.error)}
      >
        <Search className="size-[18px]" />
      </button>
      <button
        type="button"
        aria-label={t('shell.newCard')}
        className="flex size-8 items-center justify-center rounded-full text-brand-text hover:bg-pane"
        onClick={() => void bus.execute('ui.newCard.open').catch(console.error)}
      >
        <Plus className="size-5" />
      </button>
      <AccountStatus variant="avatar" />
    </div>
  )
}

/** The phone's tab bar: Home (with today's due count), Decks, Topics, Ask AI, More. */
export function TabBar() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const { pathname } = useLocation()
  const due = useDueToday()
  const pendingChanges = usePendingCount()
  // With AI off, nothing of it shows.
  const aiOn = useSettingValue('ai.enabled') === true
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
      ...(aiOn
        ? [
            {
              // Short, as the other tabs are: "Ask AI" runs long in most languages.
              label: t('shell.tabAi'),
              icon: <Sparkles />,
              path: '/ai',
              run: () => void bus.execute('nav.ai.open').catch(console.error),
              // The changes the AI left waiting for the user.
              ...(pendingChanges ? { badge: pendingChanges } : {}),
            },
          ]
        : []),
      {
        label: t('shell.more'),
        icon: <Menu />,
        path: '/more',
        run: () => void bus.execute('nav.more.open').catch(console.error),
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
            <span className="absolute -top-1 start-1/2 ms-2 rounded-full bg-brand px-1.5 font-mono text-[10px] leading-4 text-on-brand">
              {format.number(tab.badge)}
            </span>
          )}
        </a>
      ))}
    </nav>
  )
}
