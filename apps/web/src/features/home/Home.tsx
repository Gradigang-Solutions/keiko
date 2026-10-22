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
import { useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery } from '@/lib/read'
import {
  DueToday,
  Greeting,
  ResumeSession,
  StartReviewShortcut,
  useStartReview,
} from '@/features/review'
import { saveView, useView } from '@/lib/views'
import { usePhone } from '@/lib/phone'
import { EmptyHome } from './EmptyHome'
import { ResumeImport } from '@/features/import'
import { RecentRetention, Streak } from '@/features/stats'
import { masteryTone, TopicDot } from '@/components/Topic'
import { DeckTile } from '@/components/DeckTile'
import { IconButton } from '@/components/buttons/IconButton'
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
import { ItemRow } from '@/components/rows/ItemRow'
import { ListRow } from '@/components/rows/ListRow'
import { ColumnHead } from '@/components/table/ColumnHead'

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
              <PhoneDecks decks={decks} />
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
                <DecksTable decks={decks} sort={sort} />
                <RecentTopics phone={false} />
              </PanelRow>
            </>
          )}
        </>
      )}
    </Page>
  )
}

type DeckNode = NonNullable<ReturnType<typeof useQuery<'deck.list'>>>[number]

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
