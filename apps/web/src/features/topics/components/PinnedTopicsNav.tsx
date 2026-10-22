import { useLocation } from '@tanstack/react-router'
import { TopicDot } from '@/shared/ui/topics/TopicDot'
import { NavGroup } from '@/shared/ui/nav/NavGroup'
import { NavItem } from '@/shared/ui/nav/NavItem'
import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { pathOf } from '@/shared/lib/screen/pathOf'
import { TopicContextMenu } from './menu/TopicContextMenu'

export function PinnedTopicsNav({ rail }: { rail: boolean }) {
  const t = useT()
  const run = useRun()
  const { pathname } = useLocation()
  const pinned = useQueries(
    async (ask) => (await ask('topic.paths.list')).filter((topic) => topic.pinned),
    [],
  )
  if (!pinned || pinned.length === 0) return null
  return (
    <NavGroup rail={rail} label={t('shell.pinnedTopics')}>
      {pinned.map((topic) => {
        const href = pathOf({ screen: 'topic', topicId: topic.id })
        return (
          <TopicContextMenu key={topic.id} topic={topic}>
            <div>
              <NavItem
                href={href}
                run={() => run('nav.topic.open', { topicId: topic.id })}
                active={pathname === href}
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
  )
}
