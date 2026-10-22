import { MasteryBar } from '@/shared/ui/topics/MasteryBar'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { Section } from '@/shared/ui/panel/Section'
import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useRecentTopics } from '@/features/topics'
import { Panel } from '@/shared/ui/panel/Panel'

export function RecentTopicCards() {
  const t = useT()
  const run = useRun()
  const recent = useRecentTopics(5)
  if (!recent || recent.length === 0) return null
  return (
    <Section
      title={t('home.recentTopicsShort')}
      gap="tight"
      end={<TextLink onClick={() => run('nav.topics.open')}>{t('home.all')}</TextLink>}
    >
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
        {recent.map((topic) => (
          <Panel
            as="button"
            key={topic.id}
            pad="compact"
            className="w-[200px] shrink-0 snap-start gap-2"
            onClick={() => run('nav.topic.open', { topicId: topic.id })}
          >
            <span dir="auto" className="truncate font-mono text-ui">
              {topic.path}
            </span>
            <span className="text-meta text-ink-4">
              {topic.materials > 0
                ? t('home.materials', { count: topic.materials })
                : t('home.noMaterial')}
            </span>
            <MasteryBar mastery={topic.mastery} className="mt-auto" />
          </Panel>
        ))}
      </div>
    </Section>
  )
}
