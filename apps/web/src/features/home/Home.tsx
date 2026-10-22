import type { DeckSort } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import { FileText, Play, Sparkles } from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQueries, useQuery } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { reviewPath, useStartReview } from '@/features/review'
import { saveView, useView } from '@/lib/views'
import { usePhone } from '@/lib/phone'
import { CustomSessionDialog } from './CustomSession'
import { EmptyHome } from './EmptyHome'
import { ResumeImport } from '@/features/import'
import { masteryTone, TopicDot } from '@/components/Topic'
import { DeckTile } from '@/components/DeckTile'
import { BarSeries } from '@/components/Series'
import { Sparkline } from '@/components/Sparkline'
import { WeekStrip } from '@/components/WeekStrip'
import { IconButton } from '@/components/buttons/IconButton'
import { TextLink } from '@/components/buttons/TextLink'
import { Banner } from '@/components/feedback/Banner'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { BigNumber } from '@/components/figures/BigNumber'
import { LegendItem } from '@/components/figures/LegendItem'
import { Meter } from '@/components/figures/Meter'
import { StackedMeter } from '@/components/figures/StackedMeter'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { PanelHeader } from '@/components/panel/PanelHeader'
import { PanelRow } from '@/components/panel/PanelRow'
import { Pending } from '@/components/panel/Pending'
import { Section } from '@/components/panel/Section'
import { ItemRow } from '@/components/rows/ItemRow'
import { ListRow } from '@/components/rows/ListRow'
import { ColumnHead } from '@/components/table/ColumnHead'

export function Home() {
  const minute = useMinute()
  const phone = usePhone()
  const sort = useView('home.deckSort')
  const decks = useQuery('deck.list', { today: true, sort: phone ? 'due' : sort }, [minute], true)
  const startReview = useStartReview()
  const [custom, setCustom] = useState(false)
  useScreenKeys('home', { 'review.start': () => void startReview({ scope: { kind: 'all' } }) })

  if (decks === undefined) return null
  const empty = decks.every((deck) => deck.total === 0)
  return (
    <Page top="bar">
      <Greeting
        empty={empty}
        decks={empty ? 0 : decks.filter((d) => (d.today?.total ?? 0) > 0).length}
      />
      <Resume />
      <ResumeImport />
      {empty ? (
        <EmptyHome />
      ) : (
        <>
          {phone ? (
            <>
              <DueToday minute={minute} onCustom={() => setCustom(true)} phone />
              <PanelGrid cols={2} gap={3}>
                <Streak />
                <Retention />
              </PanelGrid>
              <PhoneDecks decks={decks} />
              <RecentTopics phone />
            </>
          ) : (
            <>
              <PanelRow>
                <DueToday minute={minute} onCustom={() => setCustom(true)} phone={false} />
                <PanelColumn basis={260} min gap={4}>
                  <Streak />
                  <Retention />
                </PanelColumn>
              </PanelRow>
              <PanelRow align="start">
                <DecksTable decks={decks} sort={sort} />
                <RecentTopics phone={false} />
              </PanelRow>
            </>
          )}
        </>
      )}
      <CustomSessionDialog open={custom} onOpenChange={setCustom} />
    </Page>
  )
}

type DeckNode = NonNullable<ReturnType<typeof useQuery<'deck.list'>>>[number]

function Greeting({ decks, empty }: { decks: number | undefined; empty: boolean }) {
  const t = useT()
  const format = useFormat()
  const { library } = useDevice()
  const minute = useMinute()
  const read = useQueries(
    async (ask) => ({ name: (await ask('account.get'))?.name ?? null }),
    [],
    [],
    'home.greeting',
  )
  const today = useQuery('review.today.get', undefined, [minute], true)
  const queue = useQuery('review.queue.get', {}, [minute], true)
  if (!read || !today) return <Pending height={86} />
  const hour = new Date().getHours()
  const time = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const name = read.name || library.profile?.name || 'none'
  const lead = empty
    ? t('home.emptyLead')
    : queue && decks !== undefined
      ? queue.total > 0
        ? t('home.summary', { reviews: queue.total, decks, minutes: queue.estimatedMinutes })
        : t('home.summaryNothing')
      : null
  return (
    <PageHeader
      overline={format.day(today.day, { weekday: 'short', day: 'numeric', month: 'long' })}
      title={empty ? t('home.welcome', { name }) : t('home.greeting', { time, name })}
      lead={lead}
    />
  )
}

function Resume() {
  const t = useT()
  const run = useRun()
  const minute = useMinute()
  const open = useQueries(
    async (ask) => {
      const settings = await ask('settings.get', {})
      if (!settings['general.resumeSession']) return null
      const session = await ask('review.session.state.get', {})
      return session?.inProgress ? session : null
    },
    [],
    [minute],
  )
  const current = useQuery('review.current.get', undefined, [minute])
  const router = useRouter()
  if (!open || current?.sessionId !== open.id || !current.cardId) return null
  return (
    <Banner
      tone="brand"
      title={t('home.resumeTitle')}
      detail={t('home.resumeBody', { done: current.done, total: current.total })}
    >
      <Button onClick={() => void router.navigate({ href: reviewPath(open.id) })}>
        {t('home.resume')}
      </Button>
      <Button variant="outline" onClick={() => run('review.end', { sessionId: open.id })}>
        {t('home.endSession')}
      </Button>
    </Banner>
  )
}

function DueToday({
  minute,
  onCustom,
  phone,
}: {
  minute: number
  onCustom: () => void
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const startReview = useStartReview()
  const queue = useQuery('review.queue.get', {}, [minute], true)
  // Today's count shows beside the chart.
  const forecast = useQuery('review.forecast.get', { days: 8 }, [minute], true)?.days.slice(1)
  const kinds = [
    { key: 'review', value: queue?.review ?? 0, className: 'bg-ink-1' },
    { key: 'learning', value: queue?.learning ?? 0, className: 'bg-amber' },
    { key: 'new', value: queue?.new ?? 0, className: 'bg-brand' },
  ] as const
  return (
    <Panel pad="normal" className={cn('flex-row flex-wrap gap-7', !phone && 'flex-[2_1_460px]')}>
      <PanelColumn basis={240} gap={4}>
        <div className="text-ui font-medium text-ink-3">{t('home.dueToday')}</div>
        <BigNumber
          size="jumbo"
          value={format.number(queue?.total ?? 0)}
          unit={t('home.dueTotal', {
            cards: queue?.total ?? 0,
            minutes: queue?.estimatedMinutes ?? 0,
          })}
        />
        <div className="flex flex-col gap-2">
          <StackedMeter segments={kinds} />
          <div className="flex flex-wrap gap-4 text-ui text-ink-3">
            {kinds.map(({ key, value, className }) => (
              <LegendItem
                key={key}
                swatch={className}
                label={t(`home.kind.${key}`)}
                value={format.number(value)}
              />
            ))}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap gap-2">
          <Button
            className={cn('h-10 gap-2 rounded-[9px] ps-3.5 pe-4', phone && 'h-11 w-full')}
            onClick={() => void startReview({ scope: { kind: 'all' } })}
          >
            <Play className="size-4 fill-current" />
            {t('home.startReview')}
            {!phone && (
              <span className="rounded bg-on-brand/20 px-1.25 py-0.5 font-mono text-micro">
                Space
              </span>
            )}
          </Button>
          {!phone && (
            <Button variant="outline" className="h-10 rounded-[9px] px-3.5" onClick={onCustom}>
              {t('home.customSession')}
            </Button>
          )}
        </div>
      </PanelColumn>
      {!phone && (
        <PanelColumn basis={220} gap={3} className="border-line-soft ps-6 sm:border-s">
          <div className="flex items-center justify-between">
            <div className="text-ui font-medium text-ink-3">{t('home.next7Days')}</div>
            <TextLink onClick={() => run('nav.stats.open')}>{t('home.forecast')}</TextLink>
          </div>
          <BarSeries
            height={120}
            ticks="all"
            values
            minHeight={2}
            color="var(--muted)"
            points={(forecast ?? []).map((day) => {
              const label = format.day(day.date, { weekday: 'short' })
              return {
                label,
                value: day.count,
                tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
              }
            })}
          />
        </PanelColumn>
      )}
    </Panel>
  )
}

function Streak() {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  const today = useQuery('review.today.get', undefined, [minute], true)
  if (!streak || !today) return <Pending height={132} framed />
  return (
    <Panel pad="normal">
      <div className="flex items-center justify-between">
        <div className="text-ui font-medium text-ink-3">{t('home.streak')}</div>
        <div className="text-meta text-ink-4">
          {t('home.streakBest', { best: format.number(streak.best) })}
        </div>
      </div>
      <BigNumber
        size="page"
        value={format.number(streak.current)}
        unit={t('home.streakDays', { count: streak.current })}
      />
      <WeekStrip week={streak.week} today={today.inWeek} />
    </Panel>
  )
}

/** The least span that fills the height, so a drift of a few tenths stays flat. */
const SPARK_SPAN = 0.05

function Retention() {
  const t = useT()
  const format = useFormat()
  const recent = useQuery('stats.retention.recent.get', undefined, [useMinute()], true)
  if (!recent) return <Pending height={84} framed />
  const { current, previous } = recent
  const change = current !== null && previous !== null ? (current - previous) * 100 : null
  const rolling = recent.trend.map(({ day, retention: value }) => {
    const label = format.day(day, { day: 'numeric', month: 'short' })
    return { label, value, tooltip: `${label}: ${value === null ? '–' : format.percent(value, 1)}` }
  })
  return (
    <Panel pad="normal" className="flex-row items-center">
      <div className="flex flex-1 flex-col gap-1">
        <div className="text-ui font-medium text-ink-3">{t('home.retention')}</div>
        <BigNumber
          size="figure"
          value={current === null ? '-' : format.percent(current, 1)}
          unit={
            change !== null && (
              <span
                title={t('home.retentionChange')}
                className={cn('font-mono text-meta', change < 0 ? 'text-red' : 'text-green')}
              >
                {change >= 0 ? '+' : '−'}
                {format.number(Math.round(Math.abs(change) * 10) / 10)}
              </span>
            )
          }
        />
      </div>
      {rolling.filter((point) => point.value !== null).length > 1 && (
        <span className="hidden sm:block">
          <Sparkline points={rolling} minSpan={SPARK_SPAN} width={140} height={32} />
        </span>
      )}
    </Panel>
  )
}

const COLUMNS = 'minmax(0,1fr) 56px 56px 56px 120px 92px 40px'

function DecksTable({ decks, sort }: { decks: DeckNode[]; sort: DeckSort }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <Panel clip="hidden" className="flex-[2_1_560px]">
      <PanelHeader title={t('home.decks')} count={format.number(decks.length)}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-ui font-normal">
              {t('home.sortBy', { sort: t(`home.sort.${sort}`) })}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) => saveView('home.deckSort', value as DeckSort)}
            >
              {(['due', 'name', 'studied', 'maturity'] as const).map((value) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {t(`home.sort.${value}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-ui font-normal"
          onClick={() => run('ui.newDeck.open')}
        >
          {t('home.newDeck')}
        </Button>
      </PanelHeader>
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <ColumnHead columns={COLUMNS}>
            <div>{t('home.column.name')}</div>
            <div className="text-end">{t('home.column.new')}</div>
            <div className="text-end">{t('home.column.learn')}</div>
            <div className="text-end">{t('home.column.due')}</div>
            <div>{t('home.column.maturity')}</div>
            <div>{t('home.column.lastStudied')}</div>
            <div />
          </ColumnHead>
          {decks.map((deck) => (
            <DeckLine key={deck.id} deck={deck} />
          ))}
        </div>
      </div>
    </Panel>
  )
}

function DeckLine({ deck }: { deck: DeckNode }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const startReview = useStartReview()
  const count = (value: number | undefined, tone: string) => (
    <div className={cn('text-end font-mono text-ui', value ? tone : 'text-ink-4/60')}>
      {value === undefined ? '' : format.number(value)}
    </div>
  )
  return (
    <ListRow
      className="grid h-[58px] items-center gap-3 px-4 hover:bg-pane"
      style={{ gridTemplateColumns: COLUMNS }}
    >
      <button
        type="button"
        className="flex min-w-0 items-center gap-3 text-start"
        onClick={() => run('nav.deck.open', { deckId: deck.id })}
      >
        <DeckTile deck={deck} size={30} />
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" className="truncate font-medium">
            {deck.name}
          </span>
          <span className="text-meta text-ink-4">
            {t('home.deckMeta', { cards: deck.total, topics: deck.topics })}
          </span>
        </span>
      </button>
      {count(deck.today?.new, 'text-brand-text')}
      {count(deck.today?.learning, 'text-amber')}
      {count(deck.today?.review, 'font-medium text-ink-1')}
      <div className="flex items-center gap-2">
        <Meter value={deck.matureShare} fill="bg-green" className="flex-1" />
        <span className="w-7 text-end font-mono text-caption text-ink-3">
          {format.percent(deck.matureShare)}
        </span>
      </div>
      <div className="text-ui text-ink-3 first-letter:uppercase">
        {deck.lastStudied === null ? t('home.never') : format.daysAgo(deck.lastStudied, Date.now())}
      </div>
      <IconButton
        label={t('home.studyDeck', { deck: deck.name })}
        tone="normal"
        onClick={() => void startReview({ scope: { kind: 'deck', deckId: deck.id } })}
      >
        <Play className="size-3.5" />
      </IconButton>
    </ListRow>
  )
}

function PhoneDecks({ decks }: { decks: DeckNode[] }) {
  const t = useT()
  return (
    <Section
      title={t('home.decks')}
      gap="tight"
      end={
        <div className="flex gap-3 pe-11">
          {(['home.column.new', 'decks.lrn', 'home.column.due'] as const).map((key) => (
            <span key={key} className="w-7 text-end text-micro text-ink-4">
              {t(key)}
            </span>
          ))}
        </div>
      }
    >
      <Panel clip="hidden">
        {decks.map((deck) => (
          <PhoneDeckRow key={deck.id} deck={deck} />
        ))}
      </Panel>
    </Section>
  )
}

function PhoneDeckRow({ deck }: { deck: DeckNode }) {
  const format = useFormat()
  const run = useRun()
  const count = (value: number | undefined, tone: string) => (
    <span className={cn('w-7 text-end font-mono text-ui', value ? tone : 'text-ink-4/60')}>
      {value === undefined ? '' : format.number(value)}
    </span>
  )
  return (
    <ItemRow
      icon={<DeckTile deck={deck} size={30} />}
      title={deck.name}
      end={
        <>
          {count(deck.today?.new, 'text-brand-text')}
          {count(deck.today?.learning, 'text-amber')}
          {count(deck.today?.review, 'font-medium text-ink-1')}
        </>
      }
      chevron
      onClick={() => run('nav.deck.open', { deckId: deck.id })}
    />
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
