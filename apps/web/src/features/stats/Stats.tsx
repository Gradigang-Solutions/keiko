import { statsRangeDays, statsRanges, type StatsRange } from '@keiko/commands'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Button } from '@keiko/ui-web/components/button'
import { cn } from 'cn'
import { Download, Sparkle } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useLastAnswer, useMinute, usePages, useQuery, useQueryOrNull } from '@/lib/read'
import { saveView, useView } from '@/lib/views'
import { BarSeries, LineSeries } from '@/components/Series'
import { addDay, daysBetween, Heatmap, Shares } from './charts'
import { SortHeader, useSorting } from './sorting'
import { flatDecks } from '@/lib/decks'
import { NONE } from '@/components/DeckSelect'
import { ShowMore } from '@/components/ShowMore'
import { MasteryBar } from '@/components/Topic'

/**
 * Stats (07): reviews, retention, time, learning and streak for a range and a scope (a deck, a
 * topic, everything), the review history, retention by week, the forecast, time studied, the
 * answer buttons, and the decks and topics; on a phone (M10), the essentials.
 */
export function Stats() {
  const t = useT()
  const phone = usePhone()
  const range = useView('stats.range')
  const scope = useView('stats.scope')
  useUiAction('stats.range.set', ({ range: next }) => saveView('stats.range', next))
  useUiAction('stats.scope.set', ({ deckId, topicId }) =>
    saveView('stats.scope', { ...(deckId ? { deckId } : {}), ...(topicId ? { topicId } : {}) }),
  )
  const minute = useMinute()
  // A deck or topic gone since it was chosen: everything instead.
  const summary = useQueryOrNull('stats.summary.get', { range, scope }, [minute])
  const shown = summary === null ? {} : scope
  const goal = (useQuery('settings.get', { section: 'review' })?.['review.retention'] ??
    0.9) as number
  useEffect(() => {
    if (summary === null && (scope.deckId || scope.topicId)) saveView('stats.scope', {})
  }, [summary, scope])
  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-content flex-col gap-4',
        phone ? 'px-4 pt-1 pb-4' : 'px-7 pt-8 pb-7',
      )}
    >
      <Header range={range} scope={shown} phone={phone} />
      <Kpis range={range} scope={shown} goal={goal} phone={phone} />
      <Card title={t('stats.history')}>
        <History range={range} scope={shown} />
      </Card>
      {phone ? (
        <>
          <Card title={t('stats.forecast')} detail={t('stats.next14')}>
            <Forecast scope={shown} days={14} />
          </Card>
          <ByTopic range={range} goal={goal} phone />
        </>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <RetentionCard range={range} scope={shown} goal={goal} />
            <Card title={t('stats.forecast30')} detail={<ForecastTotal scope={shown} />}>
              <Forecast scope={shown} days={30} />
            </Card>
            <TimeCard scope={shown} />
            <AnswersCard range={range} scope={shown} />
          </div>
          <ByDeck range={range} goal={goal} />
          <ByTopic range={range} goal={goal} />
        </>
      )}
    </div>
  )
}

type Scope = { deckId?: string; topicId?: string }

function Header({ range, scope, phone }: { range: StatsRange; scope: Scope; phone: boolean }) {
  const t = useT()
  const { bus, exports } = useDevice()
  const askAi = useAskAi()
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  const rangeLabels: Record<StatsRange, string> = {
    '1m': t('stats.range.1m'),
    '3m': t('stats.range.3m'),
    ytd: t('stats.range.ytd'),
    '1y': t('stats.range.1y'),
    all: t('stats.range.all'),
  }
  const deck = decks && scope.deckId ? flatDecks(decks).find((d) => d.id === scope.deckId) : null
  const topic = topics && scope.topicId ? topics.find((x) => x.id === scope.topicId) : null
  const setScope = (next: Scope) =>
    void bus.execute('ui.stats.scope.set', next).catch(console.error)
  /** The review log behind what's shown (`stats.export`), as a download. */
  const exportLog = async () => {
    try {
      const file = await bus.execute('stats.export', {
        range,
        scope: {
          ...(scope.deckId ? { deckId: scope.deckId } : {}),
          ...(scope.topicId ? { topicId: scope.topicId } : {}),
        },
      })
      await saveFile(exports, file)
    } catch (error) {
      reportFailure(t, error)
    }
  }
  const rangeControl = (
    <div
      role="radiogroup"
      aria-label={t('stats.rangeLabel')}
      className="flex rounded-lg bg-pane p-0.5 max-sm:w-full"
    >
      {statsRanges.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={range === r}
          className={cn(
            'h-7 rounded-md px-3 text-[12.5px] font-medium text-ink-3 max-sm:flex-1',
            range === r && 'bg-surface text-ink-1 shadow-xs',
          )}
          onClick={() => void bus.execute('ui.stats.range.set', { range: r }).catch(console.error)}
        >
          {t(`stats.short.${r}`)}
        </button>
      ))}
    </div>
  )
  const scopeControls = (
    <>
      <Select
        value={scope.deckId ?? NONE}
        onValueChange={(id) => setScope(id === NONE ? {} : { deckId: id })}
      >
        <SelectTrigger size="sm" className="min-w-32" aria-label={t('stats.deckScope')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('stats.allDecks')}</SelectItem>
          {flatDecks(decks ?? []).map((d) => (
            <SelectItem key={d.id} value={d.id}>
              <span dir="auto">{d.path}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={scope.topicId ?? NONE}
        onValueChange={(id) => setScope(id === NONE ? {} : { topicId: id })}
      >
        <SelectTrigger size="sm" className="min-w-32" aria-label={t('stats.topicScope')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('stats.allTopics')}</SelectItem>
          {(topics ?? []).map((x) => (
            <SelectItem key={x.id} value={x.id}>
              <span dir="auto" className="font-mono text-[12.5px]">
                {x.path}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  )
  const what = deck ? deck.path : topic ? topic.path : t('stats.everything')
  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h1 className={cn('font-serif leading-tight', phone ? 'text-[32px]' : 'text-[34px]')}>
          {t('screen.stats')}
        </h1>
        <p dir="auto" className="text-[14px] text-ink-3">
          {t('stats.subtitle', { range: rangeLabels[range], what })}
        </p>
      </div>
      <div className={cn('flex flex-wrap items-center gap-2', phone && 'w-full')}>
        {scopeControls}
        {rangeControl}
        {askAi && (
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5 bg-brand-soft text-brand-text hover:bg-brand-soft/80 max-sm:w-full"
            onClick={() =>
              askAi.explainStats(range, {
                ...(scope.deckId ? { deckId: scope.deckId } : {}),
                ...(scope.topicId ? { topicId: scope.topicId } : {}),
              })
            }
          >
            <Sparkle />
            {t('stats.explain')}
          </Button>
        )}
        {!phone && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            title={t('stats.exportLog')}
            aria-label={t('stats.exportLog')}
            onClick={() => void exportLog()}
          >
            <Download />
          </Button>
        )}
      </div>
    </header>
  )
}

function Card({
  title,
  detail,
  children,
  className,
}: {
  title: string
  detail?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-5',
        className,
      )}
    >
      <div className="flex items-baseline gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {detail && <span className="ms-auto text-[12px] text-ink-4">{detail}</span>}
      </div>
      {children}
    </section>
  )
}

function Kpis({
  range,
  scope,
  goal,
  phone,
}: {
  range: StatsRange
  scope: Scope
  goal: number
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const read = useQueryOrNull('stats.summary.get', { range, scope }, [minute], true)
  // Another range or scope keeps the numbers shown until the new ones arrive (with the range
  // they were for), so the cards don't empty and shift in between.
  const kept = useLastAnswer(read === undefined ? undefined : { summary: read, range })
  const summary = kept?.summary
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  if (!summary || !kept) return <div className="h-[112px]" />
  range = kept.range
  const change =
    summary.previousReviews === null || summary.previousReviews === 0
      ? null
      : summary.reviews / summary.previousReviews - 1
  const cells: { label: string; value: ReactNode; detail: string; tone?: string }[] = [
    {
      label: t('stats.reviews'),
      value: format.number(summary.reviews),
      detail:
        change === null
          ? t(`stats.range.${range}`)
          : t('stats.change', {
              change: `${change >= 0 ? '+' : ''}${format.percent(change)}`,
            }),
    },
    {
      label: t('stats.retention'),
      value: summary.retention === null ? '–' : format.percent(summary.retention, 1),
      detail: t('stats.goal', { goal: format.percent(goal) }),
      ...(summary.retention === null
        ? {}
        : { tone: summary.retention >= goal ? 'text-green' : 'text-amber' }),
    },
    {
      label: t('stats.time'),
      value: format.duration(summary.minutes * 60_000),
      detail: t('stats.perDay', { minutes: summary.minutesPerDay }),
    },
    {
      label: t('stats.learned'),
      value: format.number(summary.learned),
      detail: t('stats.mature', { count: summary.mature }),
    },
    {
      label: t('stats.streak'),
      value: t('stats.days', { count: summary.streak }),
      detail: t('stats.best', { count: streak?.best ?? summary.streak }),
    },
  ]
  if (phone)
    return (
      <div className="grid grid-cols-2 gap-3">
        {[cells[0]!, cells[1]!, cells[2]!, cells[4]!].map((cell) => (
          <div
            key={cell.label}
            className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-4"
          >
            <span className="text-[12.5px] text-ink-3">{cell.label}</span>
            <span className={cn('text-[26px] font-semibold tracking-[-0.01em]', cell.tone)}>
              {cell.value}
            </span>
            <span className="text-[12px] text-ink-4">{cell.detail}</span>
          </div>
        ))}
      </div>
    )
  // One strip, as a topic's: the five side by side between hairlines, their figures and padding
  // shrinking with the strip's width (`cqi`) rather than wrapping.
  return (
    <div className="@container">
      <div className="grid grid-cols-5 rounded-xl border border-line bg-surface">
        {cells.map((cell) => (
          <div
            key={cell.label}
            className="flex min-w-0 flex-col gap-1 border-e border-line-soft px-[clamp(12px,2cqi,16px)] py-4 last:border-e-0"
          >
            <span className="truncate text-[12.5px] text-ink-3">{cell.label}</span>
            <span
              className={cn(
                'text-[clamp(17px,2.9cqi,26px)] leading-tight font-semibold tracking-[-0.01em]',
                cell.tone,
              )}
            >
              {cell.value}
            </span>
            <span className="text-[12px] text-ink-4">{cell.detail}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function History({ range, scope }: { range: StatsRange; scope: Scope }) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  // Another range or scope keeps the calendar shown (with its range) until the new one is read.
  const read = useQueryOrNull('stats.heatmap.get', { range, scope }, [minute], true)
  const kept = useLastAnswer(read === undefined ? undefined : { heat: read, range })
  const heat = kept?.heat
  // Today's study day, and the weekday the week starts on.
  const study = useQuery('review.today.get', undefined, [minute], true)
  const today = study?.day
  if (!heat || !study || !today || !kept) return <div className="h-[126px]" />
  range = kept.range
  // The range's days; all of them from the first review, at least a year's.
  const days =
    statsRangeDays(range, today) ?? Math.max(365, daysBetween(heat[0]?.date ?? today, today) + 1)
  const durations = new Map(heat.map((day) => [day.date, day.durationMs]))
  return (
    <Heatmap
      counts={new Map(heat.map((day) => [day.date, day.count]))}
      start={addDay(today, -(days - 1))}
      today={today}
      weekStart={study.weekStart}
      label={(day, count) => {
        const date = format.day(day, { day: 'numeric', month: 'short', year: 'numeric' })
        const reviews = t('stats.reviewsCount', { count })
        // A day's time with its reviews, at least a minute (a few quick answers don't read as none).
        const ms = durations.get(day) ?? 0
        return count
          ? `${date}: ${reviews} · ${format.duration(Math.max(ms, 60_000))}`
          : `${date}: ${reviews}`
      }}
    />
  )
}

function RetentionCard({ range, scope, goal }: { range: StatsRange; scope: Scope; goal: number }) {
  const t = useT()
  const format = useFormat()
  const wanted = range === 'all' ? 'month' : 'week'
  const read = useQueryOrNull(
    'stats.retention.get',
    { range, scope, bucket: wanted },
    [useMinute()],
    true,
  )
  // Kept (with its bucket) while another range is read.
  const kept = useLastAnswer(read === undefined ? undefined : { trend: read, bucket: wanted })
  const trend = kept?.trend
  const bucket = kept?.bucket ?? wanted
  const values = (trend ?? []).map((point) => point.retention)
  const known = values.filter((v): v is number => v !== null)
  const min = Math.min(goal - 0.05, ...known.map((v) => Math.floor(v * 20) / 20))
  const max = Math.max(goal + 0.05, ...known.map((v) => Math.ceil(v * 20) / 20))
  return (
    <Card
      title={bucket === 'week' ? t('stats.retentionWeek') : t('stats.retentionMonth')}
      detail={t('stats.goalLine', { goal: format.percent(goal) })}
    >
      {known.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-ink-4">{t('stats.noRetention')}</p>
      ) : (
        <LineSeries
          points={trend!.map((point, i) => {
            const day = format.day(
              point.start,
              bucket === 'month'
                ? { month: 'short', year: '2-digit' }
                : { day: 'numeric', month: 'short' },
            )
            return {
              label: day,
              value: values[i] ?? null,
              tooltip: `${day}: ${values[i] === null ? '–' : format.percent(values[i]!, 1)}`,
            }
          })}
          goal={goal}
          min={Math.max(0, min)}
          max={Math.min(1, max)}
        />
      )}
    </Card>
  )
}

/**
 * Reviews due today (every card due by now, a backlog included) and on each of the `days` after
 * it, for the scope; the last answer is kept while another scope is read.
 */
function useForecast(scope: Scope, days: number) {
  const forecast = useLastAnswer(
    useQueryOrNull(
      'review.forecast.get',
      { days: days + 1, ...(scope.deckId || scope.topicId ? { scope } : {}) },
      [useMinute()],
      true,
    ),
  )
  return forecast ? { today: forecast[0]!.count, ahead: forecast.slice(1) } : forecast
}

function ForecastTotal({ scope }: { scope: Scope }) {
  const t = useT()
  const format = useFormat()
  const forecast = useForecast(scope, 30)
  if (!forecast) return null
  const total = forecast.ahead.reduce((sum, day) => sum + day.count, 0)
  return (
    <>
      {t('stats.forecastTotal', {
        total: format.number(total),
        perDay: format.number(Math.round(total / 30)),
      })}
    </>
  )
}

/**
 * Reviews due on each day from tomorrow, on a true scale. Today's are a line above it, every card
 * due by now and today's queue (what the day's limits leave of them): a backlog is what's left to
 * do now, not what's coming, so it doesn't set the chart's scale.
 */
function Forecast({ scope, days }: { scope: Scope; days: number }) {
  const t = useT()
  const format = useFormat()
  const forecast = useForecast(scope, days)
  // Today's queue is a deck's or the library's: a topic's has none.
  const queue = useQueryOrNull(
    'review.queue.get',
    scope.topicId ? null : { scope: scope.deckId ? { deckId: scope.deckId } : {} },
    [useMinute()],
    true,
  )
  if (!forecast) return <div style={{ height: 164 }} />
  const due = format.number(forecast.today)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12.5px] text-ink-3">
        {forecast.today === 0
          ? t('stats.nothingToday')
          : `${t('stats.today')}: ${
              queue
                ? t('stats.forecastToday', { due, queue: format.number(queue.total) })
                : t('stats.forecastDue', { due })
            }`}
      </p>
      <BarSeries
        color="var(--muted)"
        points={forecast.ahead.map((day) => {
          const date = format.day(day.date, { day: 'numeric', month: 'short' })
          return {
            label: date,
            value: day.count,
            tooltip: `${date}: ${t('stats.reviewsCount', { count: day.count })}`,
          }
        })}
      />
    </div>
  )
}

function TimeCard({ scope }: { scope: Scope }) {
  const t = useT()
  const format = useFormat()
  const time = useLastAnswer(
    useQueryOrNull('stats.time.get', { days: 14, scope }, [useMinute()], true),
  )
  // Averaged from the first day with time on: days before studying started don't count.
  const first = time?.findIndex((day) => day.minutes > 0) ?? -1
  const average =
    time && first >= 0
      ? Math.round(time.reduce((sum, day) => sum + day.minutes, 0) / (time.length - first))
      : 0
  return (
    <Card title={t('stats.time14')} detail={t('stats.average', { minutes: average })}>
      {time ? (
        <div className="flex flex-col gap-2">
          <BarSeries
            color="var(--color-brand)"
            points={time.map((day, i) => {
              const date =
                i === time.length - 1
                  ? t('stats.today')
                  : format.day(day.date, { day: 'numeric', month: 'short' })
              return {
                label: date,
                value: day.minutes,
                tooltip: `${date}: ${format.duration(day.minutes * 60_000)}`,
              }
            })}
          />
        </div>
      ) : (
        <div style={{ height: 140 }} />
      )}
    </Card>
  )
}

function AnswersCard({ range, scope }: { range: StatsRange; scope: Scope }) {
  const t = useT()
  const answers = useLastAnswer(
    useQueryOrNull('stats.answers.get', { range, scope }, [useMinute()], true),
  )
  return (
    <Card title={t('stats.answers')} detail={t('stats.answersDetail')}>
      {answers && answers.total > 0 ? (
        <Shares
          rows={[
            { label: t('review.rating.again'), share: answers.again, color: 'bg-red' },
            { label: t('review.rating.hard'), share: answers.hard, color: 'bg-amber' },
            { label: t('review.rating.good'), share: answers.good, color: 'bg-brand' },
            { label: t('review.rating.easy'), share: answers.easy, color: 'bg-green' },
          ]}
        />
      ) : (
        <p className="py-8 text-center text-[13px] text-ink-4">{t('stats.noAnswers')}</p>
      )}
    </Card>
  )
}

/** By deck's and By topic's tables: the same height at most, scrolling under a sticky header. */
const tableScroll = '-mx-5 max-h-[480px] overflow-auto'
const tableHead = 'sticky top-0 border-b border-line-soft bg-surface text-[11.5px] text-ink-4'

function ByDeck({ range, goal }: { range: StatsRange; goal: number }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const { sort, toggle } = useSorting(
    { deck: false, reviews: true, retention: true, time: true, mature: true },
    { by: 'reviews', descending: true },
  )
  // The query sorts the decks, a page at a time.
  const pages = usePages(
    'stats.byDeck.get',
    { range, sort: deckSorts[sort.by], descending: sort.descending },
    (page) => page.decks,
    { refresh: [useMinute()], keep: true },
  )
  const sorted = pages?.rows ?? []
  const header = (by: typeof sort.by, label: string, className: string) => (
    <SortHeader label={label} by={by} sort={sort} onSort={toggle} className={className} />
  )
  return (
    <Card title={t('stats.byDeck')}>
      <div className={tableScroll}>
        <table className="w-full min-w-[460px] text-[13px]">
          <thead className={tableHead}>
            <tr>
              {header('deck', t('stats.col.deck'), 'px-5 text-start')}
              {header('reviews', t('stats.col.reviews'), 'px-3 text-end')}
              {header('retention', t('stats.col.retention'), 'px-3 text-end')}
              {header('time', t('stats.col.time'), 'px-3 text-end')}
              {header('mature', t('stats.col.mature'), 'px-5 text-end')}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr
                key={row.deckId}
                className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-pane"
                onClick={() =>
                  void bus.execute('nav.deck.open', { deckId: row.deckId }).catch(console.error)
                }
              >
                <td dir="auto" className="px-5 py-2.5">
                  {row.path.split('::').join(' · ')}
                </td>
                <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                  {format.number(row.reviews)}
                </td>
                <td
                  className={cn(
                    'px-3 py-2.5 text-end font-mono text-[12px]',
                    row.retention !== null && row.retention < goal && 'text-amber',
                  )}
                >
                  {row.retention === null ? '–' : format.percent(row.retention, 1)}
                </td>
                <td className="px-3 py-2.5 text-end font-mono text-[12px] whitespace-nowrap">
                  {format.duration(row.minutes * 60_000)}
                </td>
                <td className="px-5 py-2.5 text-end font-mono text-[12px]">
                  {format.percent(row.matureShare)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pages && <ShowMore pages={pages} />}
      </div>
    </Card>
  )
}

/** What `stats.byDeck.get` sorts by for each column of By deck. */
const deckSorts = {
  deck: 'name',
  reviews: 'reviews',
  retention: 'retention',
  time: 'minutes',
  mature: 'mature',
} as const

/** What `stats.byTopic.get` sorts by for each column of By topic. */
const topicSorts = {
  topic: 'name',
  retention: 'retention',
  again: 'again',
  mastery: 'weakest',
} as const

/** The weakest topics a phone shows. */
const PHONE_WEAKEST = 6

/**
 * Topics with cards: on a phone the six weakest, on a wider screen a table sorted by any column,
 * weakest first to start with, a page at a time.
 */
function ByTopic({
  range,
  goal,
  phone = false,
}: {
  range: StatsRange
  goal: number
  phone?: boolean
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const { sort, toggle } = useSorting(
    { topic: false, retention: true, again: true, mastery: true },
    { by: 'mastery', descending: false },
  )
  // The query sorts the topics with cards, a page at a time; a phone reads the weakest alone.
  const pages = usePages(
    'stats.byTopic.get',
    phone
      ? { range, sort: 'weakest', withCards: true }
      : { range, sort: topicSorts[sort.by], descending: sort.descending, withCards: true },
    (page) => page.topics,
    { refresh: [useMinute()], keep: true, ...(phone ? { pageSize: PHONE_WEAKEST } : {}) },
  )
  const sorted = pages?.rows ?? []
  const weakest = phone ? sorted : []
  const header = (by: typeof sort.by, label: string, className: string) => (
    <SortHeader label={label} by={by} sort={sort} onSort={toggle} className={className} />
  )
  const open = (topicId: string) =>
    void bus.execute('nav.topic.open', { topicId }).catch(console.error)
  if (phone) {
    return (
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
          {t('stats.weakestTopics')}
        </h2>
        <ul className="overflow-hidden rounded-xl border border-line bg-surface">
          {weakest.map((row) => (
            <li key={row.topicId} className="border-b border-line-soft last:border-0">
              <button
                type="button"
                className="flex w-full items-center gap-3 px-4 py-3 text-start"
                onClick={() => open(row.topicId)}
              >
                <span dir="auto" className="min-w-0 flex-1 truncate font-mono text-[13.5px]">
                  {row.path}
                </span>
                <MasteryBar mastery={row.mastery} className="w-[96px]" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return (
    <Card
      title={t('stats.byTopic')}
      detail={
        <button
          type="button"
          className="text-brand-text hover:underline"
          onClick={() => void bus.execute('nav.topics.open').catch(console.error)}
        >
          {t('stats.allTopicsLink')}
        </button>
      }
    >
      <div className={tableScroll}>
        <table className="w-full min-w-[380px] text-[13px]">
          <thead className={tableHead}>
            <tr>
              {header('topic', t('stats.col.topic'), 'px-5 text-start')}
              {header('retention', t('stats.col.retention'), 'px-3 text-end')}
              {header('again', t('stats.col.again'), 'px-3 text-end')}
              {header('mastery', t('stats.col.mastery'), 'px-5 text-end')}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr
                key={row.topicId}
                className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-pane"
                onClick={() => open(row.topicId)}
              >
                <td dir="auto" className="px-5 py-2.5 font-mono text-[12.5px]">
                  {row.path}
                </td>
                <td
                  className={cn(
                    'px-3 py-2.5 text-end font-mono text-[12px]',
                    row.retention !== null && row.retention < goal && 'text-amber',
                  )}
                >
                  {row.retention === null ? '–' : format.percent(row.retention, 1)}
                </td>
                <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                  {format.number(row.again)}
                </td>
                <td className="px-5 py-2.5 text-end font-mono text-[12px]">
                  {format.percent(row.mastery / 100)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {pages && <ShowMore pages={pages} />}
        {pages && pages.total === 0 && (
          <p className="py-6 text-center text-[13px] text-ink-4">{t('stats.noTopics')}</p>
        )}
      </div>
    </Card>
  )
}
