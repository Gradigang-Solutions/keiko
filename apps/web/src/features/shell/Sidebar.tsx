import { cn } from '@keiko/ui-web/lib/utils'
import {
  BarChart3,
  Home,
  Inbox,
  Layers,
  PanelLeft,
  Play,
  Search,
  Settings,
  Sparkles,
  Tags,
} from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { pathOf } from '@/lib/routes'
import { useFormat } from '@/lib/format'
import { useStartReview } from '@/features/review'
import { AccountStatus } from './AccountStatus'
import { useDueToday } from './PhoneShell'
import { NavGroup } from '@/components/nav/NavGroup'
import { NavItem } from '@/components/nav/NavItem'
import { LogoMark } from '@/components/page/LogoMark'
import { TopicContextMenu } from '@/features/topics'
import { TopicDot } from '@/components/Topic'
import { usePendingCount } from '@/features/ai'
import { useUiAction } from '@/lib/actions'
import { saveView, useView } from '@/lib/views'
import { useRun } from '@/lib/errors'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'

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

export function Sidebar() {
  const t = useT()
  const run = useRun()
  const expanded = useView('sidebar.expanded')
  useUiAction('sidebar.set', ({ expanded: wanted }) =>
    saveView('sidebar.expanded', wanted ?? !expanded),
  )
  const rail = !expanded
  const toggleLabel = t(expanded ? 'shell.collapseSidebar' : 'shell.expandSidebar')
  const toggleSidebar = () => run('ui.sidebar.set')
  const toggle = (
    <button
      type="button"
      aria-label={toggleLabel}
      className="group relative flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-nav hover:bg-pane focus-visible:bg-pane"
      onClick={toggleSidebar}
    >
      <LogoMark
        size="sm"
        className="transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0"
      />
      <PanelLeft className="absolute size-5 text-ink-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 rtl:-scale-x-100" />
    </button>
  )
  const { pathname } = useLocation()
  const format = useFormat()
  const due = useDueToday()
  // One line in every language: a short label, the full one in its tooltip.
  const pendingChanges = usePendingCount()
  const aiOn = useAiEnabled()
  const shownItems = items.filter((item) => aiOn || item.command !== 'nav.ai.open')
  const startReview = useStartReview()
  const pinned = useQueries(
    async (ask) => (await ask('topic.paths.list')).filter((topic) => topic.pinned),
    [],
  )
  // On the rail the pinned label and the account keep their heights: no row moves on collapse.
  const go = (command: (typeof items)[number]['command'] | 'nav.settings.open') => () =>
    run(command)

  return (
    <nav
      aria-label={t('shell.primaryNav')}
      className={cn(
        'flex shrink-0 flex-col gap-4.5 overflow-x-hidden overflow-y-auto bg-sidebar py-3.5',
        expanded ? 'w-sidebar px-2.5' : 'w-14 items-center px-2',
      )}
    >
      {expanded ? (
        <div className="flex items-center gap-2.5 ps-2">
          {toggle}
          <div className="flex-1 font-serif text-lg leading-none font-medium tracking-heading [text-box:trim-both_cap_alphabetic]">
            Keiko
          </div>
        </div>
      ) : (
        toggle
      )}

      <NavGroup rail={rail}>
        {items.slice(0, 1).map((item) => (
          <NavItem
            key={item.command}
            href={item.path}
            run={go(item.command)}
            active={within(pathname, item.path)}
            icon={item.icon}
            rail={rail}
            label={t(item.label)}
          >
            {t(item.label)}
          </NavItem>
        ))}
        <NavItem
          run={() => void startReview({ scope: { kind: 'all' } })}
          icon={<Play />}
          rail={rail}
          label={t('shell.review')}
          {...(due !== undefined && due > 0 ? { count: format.number(due) } : {})}
        />
        {shownItems.slice(1).map((item) => (
          <NavItem
            key={item.command}
            href={item.path}
            run={go(item.command)}
            active={within(pathname, item.path)}
            icon={item.icon}
            rail={rail}
            label={t(item.label)}
          >
            {t(item.label)}
          </NavItem>
        ))}
      </NavGroup>

      {pinned && pinned.length > 0 && (
        <NavGroup rail={rail} label={t('shell.pinnedTopics')}>
          {pinned.map((topic) => {
            const route = { screen: 'topic', topicId: topic.id } as const
            return (
              <TopicContextMenu key={topic.id} topic={topic}>
                <div>
                  <NavItem
                    href={pathOf(route)}
                    run={() => run('nav.topic.open', { topicId: topic.id })}
                    active={pathname === pathOf(route)}
                    className="h-[30px] gap-2.25 font-mono text-ui"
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
        </NavGroup>
      )}

      <NavGroup rail={rail} end>
        {pendingChanges > 0 && (
          <NavItem
            run={() => run('ui.pendingChanges.open')}
            icon={<Inbox />}
            rail={rail}
            label={t('ask.pending')}
            title={t('ask.pending')}
            count={format.number(pendingChanges)}
          >
            <span className="min-w-0 truncate text-start">{t('shell.pending')}</span>
          </NavItem>
        )}
        <NavItem
          href="/settings"
          run={go('nav.settings.open')}
          active={within(pathname, '/settings')}
          icon={<Settings />}
          rail={rail}
          label={t('screen.settings')}
        >
          {t('screen.settings')}
        </NavItem>
        <AccountStatus variant={rail ? 'rail' : 'sidebar'} />
      </NavGroup>
    </nav>
  )
}
