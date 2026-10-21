import { cn } from 'cn'
import {
  BarChart3,
  Home,
  Inbox,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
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
import { NavItem, RailTip } from './NavItem'
import { TopicContextMenu } from '@/features/topics'
import { TopicDot } from '@/components/Topic'
import { usePendingCount } from '@/features/ai'
import { useUiAction } from '@/lib/actions'
import { saveView, useView } from '@/lib/views'

const items = [
  { command: 'nav.home.open', label: 'screen.home', icon: <Home />, path: '/' },
  { command: 'nav.decks.open', label: 'screen.decks', icon: <Layers />, path: '/decks' },
  { command: 'nav.topics.open', label: 'screen.topics', icon: <Tags />, path: '/topics' },
  { command: 'nav.browse.open', label: 'screen.browse', icon: <Search />, path: '/browse' },
  { command: 'nav.stats.open', label: 'screen.stats', icon: <BarChart3 />, path: '/stats' },
  { command: 'nav.ai.open', label: 'screen.ai', icon: <Sparkles />, path: '/ai' },
] as const

const within = (pathname: string, path: string) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)

function RailCount({ count }: { count: string }) {
  return (
    <span className="absolute -end-2 -top-1 min-w-4 rounded-full bg-brand px-1 text-center font-mono text-[10px] leading-4 text-on-brand">
      {count}
    </span>
  )
}

export function Sidebar() {
  const t = useT()
  const { bus } = useDevice()
  const expanded = useView('sidebar.expanded')
  useUiAction('sidebar.set', ({ expanded: wanted }) =>
    saveView('sidebar.expanded', wanted ?? !expanded),
  )
  const rail = !expanded
  const toggleLabel = t(expanded ? 'shell.collapseSidebar' : 'shell.expandSidebar')
  const toggleSidebar = () => void bus.execute('ui.sidebar.set').catch(console.error)
  // The expand icon takes the logo's place, so the header keeps its one row.
  const logo = (
    <span
      aria-hidden
      className="flex size-[26px] shrink-0 items-center justify-center rounded-nav bg-brand font-logo text-base leading-none font-semibold text-on-brand"
    >
      稽
    </span>
  )
  const { pathname } = useLocation()
  const format = useFormat()
  const due = useDueToday()
  // One line in every language: a short label, the full one in its tooltip.
  const pendingChanges = usePendingCount()
  const aiOn = useSettingValue('ai.enabled') === true
  const shownItems = items.filter((item) => aiOn || item.command !== 'nav.ai.open')
  const startReview = useStartReview()
  const pinned = useQueries(
    async (ask) => (await ask('topic.paths.list')).filter((topic) => topic.pinned),
    [],
  )
  // On the rail the pinned label and the account keep their heights: no row moves on collapse.
  const run = (command: (typeof items)[number]['command'] | 'nav.settings.open') => () => {
    bus.execute(command).catch((error: unknown) => console.error(error))
  }

  return (
    <nav
      aria-label={t('shell.primaryNav')}
      className={cn(
        'group/nav flex shrink-0 flex-col gap-[18px] overflow-x-hidden overflow-y-auto bg-sidebar py-3.5 whitespace-nowrap transition-[width] duration-200 ease-out',
        expanded ? 'w-sidebar px-2.5' : 'w-14 items-center px-2',
      )}
    >
      {expanded ? (
        <div className="flex items-center gap-2.5 ps-2">
          {logo}
          <div className="flex-1 font-serif text-lg leading-none font-medium tracking-[-0.01em]">
            Keiko
          </div>
          <button
            type="button"
            aria-label={toggleLabel}
            title={toggleLabel}
            className="flex size-[26px] shrink-0 items-center justify-center rounded-nav text-ink-3 transition-[opacity,color,background-color] duration-200 hover:bg-pane hover:text-ink-1 pointer-fine:opacity-0 pointer-fine:group-focus-within/nav:opacity-100 pointer-fine:group-hover/nav:opacity-100"
            onClick={toggleSidebar}
          >
            <PanelLeftClose className="size-5 rtl:-scale-x-100" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-label={toggleLabel}
          className="group relative flex size-[26px] items-center justify-center rounded-nav hover:bg-pane focus-visible:bg-pane"
          onClick={toggleSidebar}
        >
          <span className="flex transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0">
            {logo}
          </span>
          <PanelLeftOpen className="absolute size-5 text-ink-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 rtl:-scale-x-100" />
        </button>
      )}

      <div className={cn('flex flex-col gap-px', rail && 'items-center')}>
        {items.slice(0, 1).map((item) => (
          <NavItem
            key={item.command}
            href={item.path}
            run={run(item.command)}
            active={within(pathname, item.path)}
            icon={item.icon}
            rail={rail}
            label={t(item.label)}
          >
            {t(item.label)}
          </NavItem>
        ))}
        <RailTip rail={rail} label={t('shell.review')}>
          <button
            type="button"
            aria-label={rail ? t('shell.review') : undefined}
            className={cn(
              'relative flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0',
              rail && 'w-9 justify-center px-0',
            )}
            onClick={() => void startReview({ scope: { kind: 'all' } })}
          >
            <Play />
            {!rail && t('shell.review')}
            {due !== undefined &&
              due > 0 &&
              (rail ? (
                <RailCount count={format.number(due)} />
              ) : (
                <span className="ms-auto rounded-full bg-brand px-1.5 font-mono text-[11px] leading-[18px] text-on-brand">
                  {format.number(due)}
                </span>
              ))}
          </button>
        </RailTip>
        {shownItems.slice(1).map((item) => (
          <NavItem
            key={item.command}
            href={item.path}
            run={run(item.command)}
            active={within(pathname, item.path)}
            icon={item.icon}
            rail={rail}
            label={t(item.label)}
          >
            {t(item.label)}
          </NavItem>
        ))}
      </div>

      {pinned && pinned.length > 0 && (
        <div className={cn('flex flex-col gap-px', rail && 'items-center')}>
          {rail ? (
            <div aria-hidden className="flex w-6 items-center pb-1.5 text-[11.5px]">
              <span className="invisible">·</span>
              <span className="h-px flex-1 bg-line" />
            </div>
          ) : (
            <div className="px-2.5 pb-1.5 text-[11.5px] font-medium tracking-[0.02em] text-ink-4">
              {t('shell.pinnedTopics')}
            </div>
          )}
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
                    rail={rail}
                    label={topic.path}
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

      <div className={cn('mt-auto flex flex-col gap-px', rail && 'items-center')}>
        {pendingChanges > 0 && (
          <RailTip rail={rail} label={t('ask.pending')}>
            <button
              type="button"
              title={rail ? undefined : t('ask.pending')}
              aria-label={rail ? t('ask.pending') : undefined}
              className={cn(
                'relative flex h-8 items-center gap-2.5 rounded-nav px-2.5 text-ink-2 transition-colors hover:bg-pane [&_svg]:size-4 [&_svg]:shrink-0',
                rail && 'w-9 justify-center px-0',
              )}
              onClick={() => void bus.execute('ui.pendingChanges.open').catch(console.error)}
            >
              <Inbox />
              {rail ? (
                <RailCount count={format.number(pendingChanges)} />
              ) : (
                <>
                  <span className="min-w-0 truncate text-start">{t('shell.pending')}</span>
                  <span className="ms-auto rounded-full bg-brand px-1.5 font-mono text-[11px] leading-[18px] text-on-brand">
                    {format.number(pendingChanges)}
                  </span>
                </>
              )}
            </button>
          </RailTip>
        )}
        <NavItem
          href="/settings"
          run={run('nav.settings.open')}
          active={within(pathname, '/settings')}
          icon={<Settings />}
          rail={rail}
          label={t('screen.settings')}
        >
          {t('screen.settings')}
        </NavItem>
        <AccountStatus variant={rail ? 'rail' : 'sidebar'} />
      </div>
    </nav>
  )
}
