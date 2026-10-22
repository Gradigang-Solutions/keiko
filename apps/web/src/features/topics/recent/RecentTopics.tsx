import { cn } from '@keiko/ui-web/lib/utils'
import { FileText, Sparkles } from 'lucide-react'
import { TopicDot } from '@/components/topics/TopicDot'
import { masteryTone } from '@/components/topics/masteryTone'
import { TextLink } from '@/components/buttons/TextLink'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Meter } from '@/components/figures/Meter'
import { Panel } from '@/components/panel/Panel'
import { PanelHeader } from '@/components/panel/PanelHeader'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useRecentTopics } from './useRecentTopics'

/** Home's recent topics on wide screens: each with its mastery, materials and cards. */
export function RecentTopics() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const recent = useRecentTopics(5)
  return (
    <Panel clip="hidden" className="flex-[1_1_320px]">
      <PanelHeader title={t('home.recentTopics')}>
        <TextLink onClick={() => run('nav.topics.open')}>{t('home.allTopics')}</TextLink>
      </PanelHeader>
      <div className="flex flex-col p-2">
        {recent?.length === 0 && (
          <EmptyNote align="start" className="px-2.5">
            {t('home.noRecentTopics')}
          </EmptyNote>
        )}
        {recent?.map((topic) => {
          const tone = masteryTone(topic.mastery)
          return (
            <button
              key={topic.id}
              type="button"
              className="flex flex-col gap-1.75 rounded-lg p-2.5 text-start hover:bg-pane"
              onClick={() => run('nav.topic.open', { topicId: topic.id })}
            >
              <div className="flex w-full items-center gap-2">
                <TopicDot path={topic.path} />
                <span dir="auto" className="truncate font-mono text-ui">
                  {topic.path}
                </span>
                <span className={cn('ms-auto font-mono text-caption', tone.text)}>
                  {format.percent(topic.mastery / 100)}
                </span>
              </div>
              <Meter value={topic.mastery / 100} fill={tone.bar} className="ms-4" />
              <div className="flex items-center gap-2.5 ps-4 text-meta text-ink-4">
                <span className="flex items-center gap-1.5">
                  {topic.materials > 0 ? (
                    <FileText className="size-3" />
                  ) : (
                    <Sparkles className="size-3" />
                  )}
                  {topic.materials > 0
                    ? t('home.materials', { count: topic.materials })
                    : t('home.noMaterial')}
                </span>
                <span>·</span>
                <span>{t('home.cards', { count: topic.cards })}</span>
              </div>
            </button>
          )
        })}
      </div>
    </Panel>
  )
}
