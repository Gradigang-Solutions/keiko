import { MasteryBar } from '@/components/topics/MasteryBar'
import { TextLink } from '@/components/buttons/TextLink'
import { Section } from '@/components/panel/Section'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useRecentTopics } from './useRecentTopics'

/** Home's recent topics on phone: cards scrolling sideways, each bar coloured by mastery. */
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
          <button
            key={topic.id}
            type="button"
            className="flex w-[200px] shrink-0 snap-start flex-col gap-2 rounded-xl border border-line bg-surface p-3.5 text-start"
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
          </button>
        ))}
      </div>
    </Section>
  )
}
