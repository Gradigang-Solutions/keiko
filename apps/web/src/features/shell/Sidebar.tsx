import { Shortcut } from '@keiko/ui-web/components/shortcut'
import {
  BarChart3,
  Home,
  Inbox,
  Layers,
  Play,
  Search,
  Settings,
  Sparkles,
  Tags,
} from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useQueries, useSettingValue } from '@/lib/read'
import { pathOf } from '@/lib/routes'
import { useFormat } from '@/lib/format'
import { useStartReview } from '@/features/review'
import { AccountStatus } from './AccountStatus'
import { useDueToday } from './PhoneShell'
import { NavItem } from './NavItem'
import { TopicContextMenu } from '@/features/topics'
import { TopicDot } from '@/components/Topic'
import { usePendingCount } from '@/features/ai'

const items = [
  { command: 'nav.home.open', label: 'screen.home', icon: <Home />, path: '/' },
  { command: 'nav.decks.open', label: 'screen.decks', icon: <Layers />, path: '/decks' },
  { command: 'nav.topics.open', label: 'screen.topics', icon: <Tags />, path: '/topics' },
  { command: 'nav.browse.open', label: 'screen.browse', icon: <Search />, path: '/browse' },
  { command: 'nav.stats.open', label: 'screen.stats', icon: <BarChart3 />, path: '/stats' },
  { command: 'nav.ai.open', label: 'screen.ai', icon: <Sparkles />, path: '/ai' },
] as const

/** Whether `path` is the screen shown, or one of its items (a deck under Decks). */
const within = (pathname: string, path: string) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)

export function Sidebar() {
  const t = useT()
  const { bus } = useDevice()
  const { pathname } = useLocation()
  const format = useFormat()
  const due = useDueToday()
  const pendingChanges = usePendingCount()
  // With AI off, nothing of it shows.
  const aiOn = useSettingValue('ai.enabled') === true
  const shownItems = items.filter((item) => aiOn || item.command !== 'nav.ai.open')
  const startReview = useStartReview()
  const pinned = useQueries(
    async (ask) => (await ask('topic.paths.list')).filter((topic) => topic.pinned),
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
        {items.slice(0, 1).map((item) => (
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
        <button
          type="button"
          className="flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0"
          onClick={() => void startReview({ scope: { kind: 'all' } })}
        >
          <Play />
          {t('shell.review')}
          {due !== undefined && due > 0 && (
            <span className="ms-auto rounded-full bg-brand px-1.5 font-mono text-[11px] leading-[18px] text-on-brand">
              {format.number(due)}
            </span>
          )}
        </button>
        {shownItems.slice(1).map((item) => (
          <NavItem
            key={item.command}
            href={item.path}
            run={run(item.command)}
            active={within(pathname, item.path)}
            icon={item.icon}
          >
            {t(item.label)}
            {item.command === 'nav.ai.open' && (
              <span className="ms-auto">
                <Shortcut keys="Mod+J" />
              </span>
            )}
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
              <TopicContextMenu key={topic.id} topic={topic}>
                <div>
                  <NavItem
                    href={pathOf(route)}
                    run={() => {
                      bus
                        .execute('nav.topic.open', { topicId: topic.id })
                        .catch((error: unknown) => console.error(error))
                    }}
                    active={pathname === pathOf(route)}
                    className="h-[30px] gap-[9px] font-mono text-[12.5px]"
                    icon={<TopicDot path={topic.path} />}
                  >
                    <span dir="auto" className="truncate">
                      {topic.path}
                    </span>
                  </NavItem>
                </div>
              </TopicContextMenu>
            )
          })}
        </div>
      )}

      <div className="mt-auto flex flex-col gap-px">
        {pendingChanges > 0 && (
          <button
            type="button"
            className="flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0"
            onClick={() => void bus.execute('ui.pendingChanges.open').catch(console.error)}
          >
            <Inbox />
            {t('ask.pending')}
            <span className="ms-auto rounded-full bg-brand px-1.5 font-mono text-[11px] leading-[18px] text-on-brand">
              {format.number(pendingChanges)}
            </span>
          </button>
        )}
        <NavItem
          href="/settings"
          run={run('nav.settings.open')}
          active={within(pathname, '/settings')}
          icon={<Settings />}
        >
          {t('screen.settings')}
        </NavItem>
        <AccountStatus />
      </div>
    </nav>
  )
}
