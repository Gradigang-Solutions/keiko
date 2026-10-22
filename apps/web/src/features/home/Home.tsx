import { cn } from '@keiko/ui-web/lib/utils'
import { FileText, Sparkles } from 'lucide-react'
import { useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery } from '@/lib/read'
import { DueToday, Greeting, ResumeSession, StartReviewShortcut } from '@/features/review'
import { useView } from '@/lib/views'
import { usePhone } from '@/lib/phone'
import { EmptyHome } from './EmptyHome'
import { ResumeImport } from '@/features/import'
import { PhoneTodayDecks, TodayDeckTable } from '@/features/decks'
import { RecentRetention, Streak } from '@/features/stats'
import { masteryTone, TopicDot } from '@/components/Topic'
import { TextLink } from '@/components/buttons/TextLink'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Meter } from '@/components/figures/Meter'
import { Page } from '@/components/page/Page'
import { Panel } from '@/components/panel/Panel'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { PanelHeader } from '@/components/panel/PanelHeader'
import { PanelRow } from '@/components/panel/PanelRow'
import { Section } from '@/components/panel/Section'

export function Home() {
  const minute = useMinute()
  const phone = usePhone()
  const sort = useView('home.deckSort')
  const decks = useQuery('deck.list', { today: true, sort: phone ? 'due' : sort }, [minute], true)

  if (decks === undefined) return null
  const empty = decks.every((deck) => deck.total === 0)
  return (
    <Page top="bar">
      <StartReviewShortcut />
      <Greeting />
      <ResumeSession />
      <ResumeImport />
      {empty ? (
        <EmptyHome />
      ) : (
        <>
          {phone ? (
            <>
              <DueToday />
              <PanelGrid cols={2} gap={3}>
                <Streak />
                <RecentRetention />
              </PanelGrid>
              <PhoneTodayDecks />
              <RecentTopics phone />
            </>
          ) : (
            <>
              <PanelRow>
                <DueToday />
                <PanelColumn basis={260} min gap={4}>
                  <Streak />
                  <RecentRetention />
                </PanelColumn>
              </PanelRow>
              <PanelRow align="start">
                <TodayDeckTable />
                <RecentTopics phone={false} />
              </PanelRow>
            </>
          )}
        </>
      )}
    </Page>
  )
}

function RecentTopics({ phone }: { phone: boolean }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const topics = useQuery('topic.list', { sort: 'studied' }, [useMinute()], true)
  const recent = (topics ?? []).filter((topic) => topic.lastStudied !== null).slice(0, 5)
  const open = (topicId: string) => run('nav.topic.open', { topicId })
  if (phone) {
    if (recent.length === 0) return null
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
              onClick={() => open(topic.id)}
            >
              <span dir="auto" className="truncate font-mono text-ui">
                {topic.path}
              </span>
              <span className="text-meta text-ink-4">
                {topic.materials > 0
                  ? t('home.materials', { count: topic.materials })
                  : t('home.noMaterial')}
              </span>
              <span className="mt-auto flex items-center gap-2">
                <Meter value={topic.mastery / 100} fill="bg-green" className="flex-1" />
                <span className="font-mono text-caption text-ink-3">
                  {format.percent(topic.mastery / 100)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </Section>
    )
  }
  return (
    <Panel clip="hidden" className="flex-[1_1_320px]">
      <PanelHeader title={t('home.recentTopics')}>
        <TextLink onClick={() => run('nav.topics.open')}>{t('home.allTopics')}</TextLink>
      </PanelHeader>
      <div className="flex flex-col p-2">
        {topics && recent.length === 0 && (
          <EmptyNote align="start" className="px-2.5">
            {t('home.noRecentTopics')}
          </EmptyNote>
        )}
        {recent.map((topic) => {
          const tone = masteryTone(topic.mastery)
          return (
            <button
              key={topic.id}
              type="button"
              className="flex flex-col gap-1.75 rounded-[9px] p-2.5 text-start hover:bg-pane"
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
