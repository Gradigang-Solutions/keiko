import type { DeckSort } from '@keiko/commands'
import { addDays, studyDay } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from 'cn'
import { ChevronRight, FileText, Play, Sparkles } from 'lucide-react'
import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { useDevice } from '../deviceContext'
import { reportFailure } from '../errors'
import { useFormat } from '../format'
import { useT } from '../language'
import { useMinute, useQuery, useRead } from '../read'
import { useScreenKeys } from '../shortcuts'
import { reviewPath, useStartReview } from '../review/start'
import { WeekStrip } from '../review/SessionComplete'
import { useView } from '../views'
import { usePhone } from '../phone'
import { DeckTile, initials } from '../decks/Decks'
import { CustomSessionDialog } from './CustomSession'
import { TopicDot } from '../topics/shared'
import { ResumeImport } from '../import/ResumeImport'

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** Home (01): how much there is to do today, whether it's kept up, and where to look next. */
export function Home() {
  const t = useT()
  const { bus } = useDevice()
  const minute = useMinute()
  const decks = useQuery('deck.list', undefined, [minute])
  const startReview = useStartReview()
  const [custom, setCustom] = useState(false)
  const phone = usePhone()
  useScreenKeys('home', { 'review.start': () => void startReview({ scope: { kind: 'all' } }) })

  if (decks === undefined) return null
  const empty = decks.every((deck) => deck.total === 0)
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-5 px-4 pt-1 pb-10 sm:gap-7 sm:px-7 sm:pt-8 sm:pb-24">
      <Greeting decks={empty ? 0 : decks.filter((d) => d.due + d.learning + d.new > 0).length} />
      <Resume />
      <ResumeImport />
      {empty ? (
        <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-6 py-[22px]">
          <h2 className="text-[15px] font-semibold">{t('home.emptyTitle')}</h2>
          <p className="max-w-[560px] text-[14px] text-ink-3">{t('home.emptyBody')}</p>
          <div className="mt-2 flex gap-2">
            <Button onClick={() => void bus.execute('ui.newDeck.open').catch(console.error)}>
              {t('home.newDeck')}
            </Button>
            <Button
              variant="outline"
              onClick={() => void bus.execute('ui.newCard.open').catch(console.error)}
            >
              {t('shell.newCard')}
            </Button>
          </div>
        </section>
      ) : (
        <>
          {phone ? (
            // M01: Due today, then Streak and Retention side by side, the decks as a list and the
            // recent topics as a row.
            <>
              <DueToday minute={minute} onCustom={() => setCustom(true)} phone />
              <section className="grid grid-cols-2 gap-3">
                <Streak />
                <Retention />
              </section>
              <PhoneDecks decks={decks} minute={minute} />
              <RecentTopics phone />
            </>
          ) : (
            <>
              <section className="flex flex-wrap gap-4">
                <DueToday minute={minute} onCustom={() => setCustom(true)} phone={false} />
                <div className="flex min-w-[260px] flex-[1_1_260px] flex-col gap-4">
                  <Streak />
                  <Retention />
                </div>
              </section>
              <section className="flex flex-wrap items-start gap-4">
                <DecksTable decks={decks} minute={minute} />
                <RecentTopics phone={false} />
              </section>
            </>
          )}
        </>
      )}
      <CustomSessionDialog open={custom} onOpenChange={setCustom} />
    </div>
  )
}

/** The study day's date, a greeting by the time of day, and today's work in a sentence. */
function Greeting({ decks }: { decks: number }) {
  const t = useT()
  const format = useFormat()
  const { library } = useDevice()
  const read = useRead(
    async ({ local, settings }) => ({
      name: (await local.get('account', 'device'))?.name ?? null,
      dayStart: await settings.get('general.dayStart'),
    }),
    [],
  )
  const queue = useQuery('review.queue.get', {}, [useMinute()])
  if (!read) return <div className="h-[86px]" />
  const now = Date.now()
  const hour = new Date(now).getHours()
  const time = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const name = read.name || library.profile?.name || 'none'
  return (
    <section className="flex flex-col gap-1.5">
      <div className="font-mono text-[12.5px] tracking-[0.02em] text-ink-4 uppercase">
        {format.day(studyDay(now, timeZone(), read.dayStart), {
          weekday: 'short',
          day: 'numeric',
          month: 'long',
        })}
      </div>
      <h1 className="font-serif text-[36px] leading-[1.1] font-normal tracking-[-0.015em]">
        {t('home.greeting', { time, name })}
      </h1>
      {queue && (
        <p className="text-[15px] text-ink-3">
          {queue.total > 0
            ? t('home.summary', {
                reviews: queue.total,
                decks: Math.max(1, decks),
                minutes: queue.estimatedMinutes,
              })
            : t('home.summaryNothing')}
        </p>
      )}
    </section>
  )
}

/** A session the app closed in the middle of today: resume it, or end it so sync can run. */
function Resume() {
  const t = useT()
  const { bus } = useDevice()
  const minute = useMinute()
  const open = useRead(
    async ({ local, settings }) => {
      // "Resume unfinished session" off: Home doesn't offer it (Start review ends it).
      if (!(await settings.get('general.resumeSession'))) return null
      const dayStart = await settings.get('general.dayStart')
      const today = studyDay(Date.now(), timeZone(), dayStart)
      const sessions = await local.all('sessions')
      return (
        sessions
          .filter(
            (s) => s.endedAt === null && studyDay(s.startedAt, timeZone(), dayStart) === today,
          )
          .toSorted((a, b) => b.startedAt - a.startedAt)[0] ?? null
      )
    },
    [],
    [minute],
  )
  const current = useQuery('review.current.get', undefined, [minute])
  const router = useRouter()
  if (!open || current?.sessionId !== open.id || !current.cardId) return null
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl border border-brand/30 bg-brand-soft px-6 py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14px] font-semibold">{t('home.resumeTitle')}</span>
        <span className="text-[13px] text-ink-3">
          {t('home.resumeBody', { done: current.done, total: current.total })}
        </span>
      </div>
      <Button onClick={() => void router.navigate({ href: reviewPath(open.id) })}>
        {t('home.resume')}
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          void bus
            .execute('review.end', { sessionId: open.id })
            .catch((e: unknown) => reportFailure(t, e))
        }
      >
        {t('home.endSession')}
      </Button>
    </section>
  )
}

/** Today's cards, split by kind; starting a review; and the week ahead. */
function DueToday({
  minute,
  onCustom,
  phone,
}: {
  minute: number
  onCustom: () => void
  /** On a phone: no forecast and no Custom session, Start review across the card. */
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const startReview = useStartReview()
  const queue = useQuery('review.queue.get', {}, [minute])
  const forecast = useQuery('review.forecast.get', { days: 7 }, [minute])
  const kinds = [
    { kind: 'review', count: queue?.review ?? 0, color: 'bg-ink-1' },
    { kind: 'learning', count: queue?.learning ?? 0, color: 'bg-amber' },
    { kind: 'new', count: queue?.new ?? 0, color: 'bg-brand' },
  ] as const
  const busiest = Math.max(1, ...(forecast ?? []).map((day) => day.count))
  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap gap-7 rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgba(20,20,30,0.03)]',
        phone ? 'px-5 py-[18px]' : 'flex-[2_1_460px] px-6 py-[22px]',
      )}
    >
      <div className="flex flex-[1_1_240px] flex-col gap-4">
        <div className="text-[13px] font-medium text-ink-3">{t('home.dueToday')}</div>
        <div className="flex items-baseline gap-2.5">
          <div className="text-[56px] leading-none font-medium tracking-[-0.035em]">
            {format.number(queue?.total ?? 0)}
          </div>
          <div className="text-[13px] text-ink-4">
            {t('home.dueTotal', {
              cards: queue?.total ?? 0,
              minutes: queue?.estimatedMinutes ?? 0,
            })}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-[3px] bg-line-soft">
            {kinds.map(({ kind, count, color }) =>
              count > 0 ? <div key={kind} className={color} style={{ flex: count }} /> : null,
            )}
          </div>
          <div className="flex flex-wrap gap-4 text-[12.5px] text-ink-3">
            {kinds.map(({ kind, count, color }) => (
              <span key={kind} className="flex items-center gap-1.5">
                <span className={cn('size-[7px] rounded-[2px]', color)} />
                {t(`home.kind.${kind}`)}
                <b className="font-mono font-medium text-ink-1">{format.number(count)}</b>
              </span>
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
              <span className="rounded-[4px] bg-white/20 px-[5px] py-0.5 font-mono text-[11px]">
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
      </div>
      {!phone && (
        <div className="flex flex-[1_1_220px] flex-col gap-3 border-line-soft ps-6 sm:border-s">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-medium text-ink-3">{t('home.next7Days')}</div>
            <button
              type="button"
              className="text-[12.5px] text-brand-text hover:underline"
              onClick={() => void bus.execute('nav.stats.open').catch(console.error)}
            >
              {t('home.forecast')}
            </button>
          </div>
          <div className="flex h-24 items-end gap-2 pt-2">
            {(forecast ?? []).map((day, i) => (
              <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                <div className="font-mono text-[10.5px] text-ink-4">{format.number(day.count)}</div>
                <div
                  className={cn('w-full rounded', i === 0 ? 'bg-brand' : 'bg-line')}
                  style={{ height: `${Math.max(2, (64 * day.count) / busiest)}px` }}
                />
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            {(forecast ?? []).map((day, i) => (
              <div
                key={day.date}
                className={cn(
                  'flex-1 text-center text-[11px]',
                  i === 0 ? 'text-ink-1' : 'text-ink-4',
                )}
              >
                {i === 0 ? t('home.today') : format.day(day.date, { weekday: 'short' })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Days in a row with a review: the current run, the best, and this week. */
function Streak() {
  const t = useT()
  const format = useFormat()
  const streak = useQuery('review.streak.get', undefined, [useMinute()])
  const weekStart = useRead(({ settings }) => settings.get('general.weekStart'), [])
  const dayStart = useRead(({ settings }) => settings.get('general.dayStart'), [])
  if (!streak || !weekStart || !dayStart) return <Card className="h-[132px]" />
  const first = { monday: 1, sunday: 0, saturday: 6 }[weekStart]
  const today = new Date(`${studyDay(Date.now(), timeZone(), dayStart)}T12:00:00`).getDay()
  return (
    <Card className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-medium text-ink-3">{t('home.streak')}</div>
        <div className="text-[12px] text-ink-4">
          {t('home.streakBest', { best: format.number(streak.best) })}
        </div>
      </div>
      <div className="flex items-baseline gap-2">
        <div className="text-[34px] leading-none font-medium tracking-[-0.03em]">
          {format.number(streak.current)}
        </div>
        <div className="text-[13px] text-ink-4">
          {t('home.streakDays', { count: streak.current })}
        </div>
      </div>
      <WeekStrip week={streak.week} today={(today - first + 7) % 7} />
    </Card>
  )
}

/** Recall of mature cards over the last 30 days, against the 30 before, and its trend. */
function Retention() {
  const t = useT()
  const format = useFormat()
  const trend = useQuery('stats.retention.get', { range: '3m', bucket: 'day' }, [useMinute()])
  const dayStart = useRead(({ settings }) => settings.get('general.dayStart'), [])
  if (!trend || !dayStart) return <Card className="h-[84px]" />
  const today = studyDay(Date.now(), timeZone(), dayStart)
  const since = (days: number) => addDays(today, -days + 1)
  const share = (from: string, to: string) => {
    const days = trend.filter((d) => d.start >= from && d.start < to)
    const graded = days.reduce((n, d) => n + d.graded, 0)
    return graded ? 1 - days.reduce((n, d) => n + d.forgotten, 0) / graded : null
  }
  const current = share(since(30), addDays(today, 1))
  const previous = share(since(60), since(30))
  const change = current !== null && previous !== null ? (current - previous) * 100 : null
  const points = trend.filter((d) => d.start >= since(30) && d.retention !== null)
  return (
    <Card className="flex items-center gap-4">
      <div className="flex flex-1 flex-col gap-1">
        <div className="text-[13px] font-medium text-ink-3">{t('home.retention')}</div>
        <div className="flex items-baseline gap-2">
          <div className="text-[26px] leading-none font-medium tracking-[-0.02em]">
            {current === null ? '—' : format.percent(current, 1)}
          </div>
          {change !== null && (
            <div
              title={t('home.retentionChange')}
              className={cn('font-mono text-[12px]', change < 0 ? 'text-red' : 'text-green')}
            >
              {change >= 0 ? '+' : '−'}
              {format.number(Math.round(Math.abs(change) * 10) / 10)}
            </div>
          )}
        </div>
      </div>
      {points.length > 1 && (
        // Half a phone's width has no room for the trend.
        <span className="hidden sm:block">
          <Sparkline values={points.map((d) => d.retention!)} />
        </span>
      )}
    </Card>
  )
}

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const path = values
    .map((v, i) => `${(i * 96) / (values.length - 1)},${30 - ((v - min) * 26) / span - 2}`)
    .join(' ')
  return (
    <svg
      width="96"
      height="30"
      viewBox="0 0 96 30"
      aria-hidden
      className="shrink-0 rtl:-scale-x-100"
    >
      <polyline points={path} fill="none" stroke="var(--green)" strokeWidth="1.6" />
    </svg>
  )
}

function Card({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn('rounded-xl border border-line bg-surface px-5 py-[18px]', className)}>
      {children}
    </div>
  )
}

type DeckNode = NonNullable<ReturnType<typeof useQuery<'deck.list'>>>[number]

const sorts: Record<DeckSort, (a: DeckNode, b: DeckNode) => number> = {
  due: (a, b) => b.due + b.learning + b.new - (a.due + a.learning + a.new),
  name: () => 0,
  studied: (a, b) => (b.lastStudied ?? -Infinity) - (a.lastStudied ?? -Infinity),
  maturity: (a, b) => b.maturity - a.maturity,
}

const COLUMNS = 'grid-cols-[minmax(0,1fr)_56px_56px_56px_120px_92px_40px]'

/** The top-level decks, with today's counts, maturity and when each was last studied. */
function DecksTable({ decks, minute }: { decks: DeckNode[]; minute: number }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const sort = useView('home.deckSort')
  const sorted = decks.toSorted((a, b) => sorts[sort](a, b) || a.name.localeCompare(b.name))
  return (
    <div className="min-w-0 flex-[2_1_560px] overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2.5 border-b border-line-soft px-5 py-4">
        <div className="text-[15px] font-semibold tracking-[-0.01em]">{t('home.decks')}</div>
        <div className="text-[12.5px] text-ink-4">{format.number(decks.length)}</div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="ms-auto h-7 text-[12.5px] font-normal">
              {t('home.sortBy', { sort: t(`home.sort.${sort}`) })}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) =>
                void bus
                  .execute('ui.home.deckSort.set', { sort: value as DeckSort })
                  .catch(console.error)
              }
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
          className="h-7 text-[12.5px] font-normal"
          onClick={() => void bus.execute('ui.newDeck.open').catch(console.error)}
        >
          {t('home.newDeck')}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div
            className={cn(
              'grid items-center gap-3 border-b border-line-soft px-5 py-2.5 text-[11.5px] font-medium tracking-[0.02em] text-ink-4',
              COLUMNS,
            )}
          >
            <div>{t('home.column.name')}</div>
            <div className="text-end">{t('home.column.new')}</div>
            <div className="text-end">{t('home.column.learn')}</div>
            <div className="text-end">{t('home.column.due')}</div>
            <div>{t('home.column.maturity')}</div>
            <div>{t('home.column.lastStudied')}</div>
            <div />
          </div>
          {sorted.map((deck) => (
            <DeckLine key={deck.id} deck={deck} minute={minute} />
          ))}
        </div>
      </div>
    </div>
  )
}

function DeckLine({ deck, minute }: { deck: DeckNode; minute: number }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const startReview = useStartReview()
  const today = useQuery('review.queue.get', { scope: { deckId: deck.id } }, [minute])
  const count = (value: number | undefined, tone: string) => (
    <div className={cn('text-end font-mono text-[13px]', value ? tone : 'text-ink-4/60')}>
      {value === undefined ? '' : format.number(value)}
    </div>
  )
  return (
    <div
      className={cn(
        'grid h-[58px] items-center gap-3 border-b border-line-soft px-5 last:border-b-0 hover:bg-pane',
        COLUMNS,
      )}
    >
      <button
        type="button"
        className="flex min-w-0 items-center gap-3 text-start"
        onClick={() => void bus.execute('nav.deck.open', { deckId: deck.id }).catch(console.error)}
      >
        <span
          className="flex size-[30px] shrink-0 items-center justify-center rounded-lg text-[12px] font-semibold"
          style={{
            background: `var(--deck-${deck.color}-tint)`,
            color: `var(--deck-${deck.color}-ink)`,
          }}
        >
          {initials(deck.name)}
        </span>
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" className="truncate font-medium">
            {deck.name}
          </span>
          <span className="text-[12px] text-ink-4">
            {t('home.deckMeta', { cards: deck.total, topics: deck.topics })}
          </span>
        </span>
      </button>
      {count(today?.new, 'text-brand-text')}
      {count(today?.learning, 'text-amber')}
      {count(today?.review, 'font-medium text-ink-1')}
      <div className="flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-sm bg-line-soft">
          <div className="h-full rounded-sm bg-green" style={{ width: `${deck.maturity}%` }} />
        </div>
        <span className="w-7 text-end font-mono text-[11.5px] text-ink-3">
          {format.percent(deck.maturity / 100)}
        </span>
      </div>
      <div className="text-[12.5px] text-ink-3 first-letter:uppercase">
        {deck.lastStudied === null ? t('home.never') : format.daysAgo(deck.lastStudied, Date.now())}
      </div>
      <button
        type="button"
        aria-label={t('home.studyDeck', { deck: deck.name })}
        className="flex size-[30px] items-center justify-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-pane"
        onClick={() => void startReview({ scope: { kind: 'deck', deckId: deck.id } })}
      >
        <Play className="size-3.5" />
      </button>
    </div>
  )
}

/** M01's decks: a list of the top-level decks with today's counts; a deck opens on tap. */
function PhoneDecks({ decks, minute }: { decks: DeckNode[]; minute: number }) {
  const t = useT()
  const sorted = decks.toSorted((a, b) => sorts.due(a, b) || a.name.localeCompare(b.name))
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline gap-3 pe-11">
        <h2 className="flex-1 text-[17px] font-semibold">{t('home.decks')}</h2>
        {(['home.column.new', 'decks.lrn', 'home.column.due'] as const).map((key) => (
          <span key={key} className="w-7 text-end text-[11px] text-ink-4">
            {t(key)}
          </span>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {sorted.map((deck) => (
          <PhoneDeckRow key={deck.id} deck={deck} minute={minute} />
        ))}
      </div>
    </section>
  )
}

function PhoneDeckRow({ deck, minute }: { deck: DeckNode; minute: number }) {
  const format = useFormat()
  const { bus } = useDevice()
  const today = useQuery('review.queue.get', { scope: { deckId: deck.id } }, [minute])
  const count = (value: number | undefined, tone: string) => (
    <span className={cn('w-7 text-end font-mono text-[13px]', value ? tone : 'text-ink-4/60')}>
      {value === undefined ? '' : format.number(value)}
    </span>
  )
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 border-b border-line-soft px-4 py-3 text-start last:border-b-0"
      onClick={() => void bus.execute('nav.deck.open', { deckId: deck.id }).catch(console.error)}
    >
      <DeckTile deck={deck} size={30} />
      <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
        {deck.name}
      </span>
      {count(today?.new, 'text-brand-text')}
      {count(today?.learning, 'text-amber')}
      {count(today?.review, 'font-medium text-ink-1')}
      <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />
    </button>
  )
}

/** The topics studied most recently, with mastery and material. */
function RecentTopics({ phone }: { phone: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const topics = useQuery('topic.list', { sort: 'studied' }, [useMinute()])
  const recent = (topics ?? []).filter((topic) => topic.lastStudied !== null).slice(0, 5)
  const open = (topicId: string) =>
    void bus.execute('nav.topic.open', { topicId }).catch(console.error)
  if (phone) {
    // M01: a row of cards, scrolled sideways.
    if (recent.length === 0) return null
    return (
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline">
          <h2 className="text-[17px] font-semibold">{t('home.recentTopicsShort')}</h2>
          <button
            type="button"
            className="ms-auto text-[13px] text-brand-text"
            onClick={() => void bus.execute('nav.topics.open').catch(console.error)}
          >
            {t('home.all')}
          </button>
        </div>
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
          {recent.map((topic) => (
            <button
              key={topic.id}
              type="button"
              className="flex w-[200px] shrink-0 snap-start flex-col gap-2 rounded-xl border border-line bg-surface p-3.5 text-start"
              onClick={() => open(topic.id)}
            >
              <span dir="auto" className="truncate font-mono text-[12.5px]">
                {topic.path}
              </span>
              <span className="text-[12px] text-ink-4">
                {topic.materials > 0
                  ? t('home.materials', { count: topic.materials })
                  : t('home.noMaterial')}
              </span>
              <span className="mt-auto flex items-center gap-2">
                <span className="h-1 flex-1 overflow-hidden rounded-sm bg-line-soft">
                  <span className="block h-full bg-green" style={{ width: `${topic.mastery}%` }} />
                </span>
                <span className="font-mono text-[11.5px] text-ink-3">
                  {format.percent(topic.mastery / 100)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
    )
  }
  return (
    <div className="min-w-0 flex-[1_1_320px] overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2.5 border-b border-line-soft px-5 py-4">
        <div className="text-[15px] font-semibold tracking-[-0.01em]">{t('home.recentTopics')}</div>
        <button
          type="button"
          className="ms-auto text-[12.5px] text-brand-text hover:underline"
          onClick={() => void bus.execute('nav.topics.open').catch(console.error)}
        >
          {t('home.allTopics')}
        </button>
      </div>
      <div className="flex flex-col p-2">
        {topics && recent.length === 0 && (
          <p className="px-2.5 py-3 text-[13px] text-ink-4">{t('home.noRecentTopics')}</p>
        )}
        {recent.map((topic) => {
          const tone =
            topic.mastery >= 70
              ? { text: 'text-green', bar: 'bg-green' }
              : topic.mastery >= 50
                ? { text: 'text-ink-3', bar: 'bg-ink-3' }
                : { text: 'text-amber', bar: 'bg-amber' }
          return (
            <button
              key={topic.id}
              type="button"
              className="flex flex-col gap-[7px] rounded-[9px] p-2.5 text-start hover:bg-pane"
              onClick={() =>
                void bus.execute('nav.topic.open', { topicId: topic.id }).catch(console.error)
              }
            >
              <div className="flex w-full items-center gap-2">
                <TopicDot path={topic.path} />
                <span dir="auto" className="truncate font-mono text-[12.5px]">
                  {topic.path}
                </span>
                <span className={cn('ms-auto font-mono text-[11.5px]', tone.text)}>
                  {format.percent(topic.mastery / 100)}
                </span>
              </div>
              <div className="w-full ps-4">
                <div className="h-[3px] overflow-hidden rounded-sm bg-line-soft">
                  <div className={cn('h-full', tone.bar)} style={{ width: `${topic.mastery}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-2.5 ps-4 text-[12px] text-ink-4">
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
    </div>
  )
}
