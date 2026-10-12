import { BarChart3, Home, Layers, Search, Settings, Tags } from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import { useDevice } from '../deviceContext'
import { useT } from '../language'
import { useRead } from '../read'
import { pathOf } from '../routes'
import { NavItem } from './NavItem'

const items = [
  { command: 'nav.home.open', label: 'screen.home', icon: <Home />, path: '/' },
  { command: 'nav.decks.open', label: 'screen.decks', icon: <Layers />, path: '/decks' },
  { command: 'nav.topics.open', label: 'screen.topics', icon: <Tags />, path: '/topics' },
  { command: 'nav.browse.open', label: 'screen.browse', icon: <Search />, path: '/browse' },
  { command: 'nav.stats.open', label: 'screen.stats', icon: <BarChart3 />, path: '/stats' },
] as const

/** Whether `path` is the screen shown, or one of its items (a deck under Decks). */
const within = (pathname: string, path: string) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)

export function Sidebar() {
  const t = useT()
  const { bus } = useDevice()
  const { pathname } = useLocation()
  const pinned = useRead(
    async ({ synced }) =>
      (await synced.all('topics'))
        .filter((topic) => topic.pinned && !topic.deleted)
        .toSorted((a, b) => (a.path < b.path ? -1 : 1)),
    [],
  )
  const run = (command: (typeof items)[number]['command'] | 'nav.settings.open') => () => {
    bus.execute(command).catch((error: unknown) => console.error(error))
  }

  return (
    <nav
      aria-label={t('shell.primaryNav')}
      className="flex w-sidebar shrink-0 flex-col gap-[18px] bg-sidebar px-2.5 py-3.5"
    >
      <div className="flex items-center gap-2.5 px-2 py-1">
        <div
          aria-hidden
          className="flex size-[26px] items-center justify-center rounded-nav bg-brand font-logo text-base leading-none font-semibold text-[#FAFAF8]"
        >
          稽
        </div>
        <div className="font-serif text-lg leading-none font-medium tracking-[-0.01em]">Keiko</div>
      </div>

      <div className="flex flex-col gap-px">
        {items.map((item) => (
          <NavItem
            key={item.command}
            href={item.path}
            run={run(item.command)}
            active={within(pathname, item.path)}
            icon={item.icon}
          >
            {t(item.label)}
          </NavItem>
        ))}
      </div>

      {pinned && pinned.length > 0 && (
        <div className="flex flex-col gap-px">
          <div className="px-2.5 pb-1.5 text-[11.5px] font-medium tracking-[0.02em] text-ink-4">
            {t('shell.pinnedTopics')}
          </div>
          {pinned.map((topic) => {
            const route = { screen: 'topic', topicId: topic.id } as const
            return (
              <NavItem
                key={topic.id}
                href={pathOf(route)}
                run={() => {
                  bus
                    .execute('nav.topic.open', { topicId: topic.id })
                    .catch((error: unknown) => console.error(error))
                }}
                active={pathname === pathOf(route)}
                className="h-[30px] gap-[9px] font-mono text-[12.5px]"
                icon={<span className="size-2 shrink-0 rounded-[2px] bg-ink-4" />}
              >
                <span dir="auto" className="truncate">
                  {topic.path}
                </span>
              </NavItem>
            )
          })}
        </div>
      )}

      <div className="mt-auto flex flex-col gap-px">
        <NavItem
          href="/settings"
          run={run('nav.settings.open')}
          active={within(pathname, '/settings')}
          icon={<Settings />}
        >
          {t('screen.settings')}
        </NavItem>
        <div className="mt-2 flex flex-col border-t border-line px-2.5 pt-2.5 pb-1 leading-tight">
          {/* Sign-in and sync status come with accounts (W3). */}
          <span className="text-[13px] font-medium">{t('shell.device')}</span>
          <span className="text-[11.5px] text-ink-4">{t('shell.notSyncing')}</span>
        </div>
      </div>
    </nav>
  )
}
