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
import { Download } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useLastAnswer, useMinute, useQuery, useQueryOrNull } from '@/lib/read'
import { saveView, useView } from '@/lib/views'
import { addDay, Bars, daysBetween, Heatmap, Line, Shares } from './charts'
import { type DeckNode, flatDecks } from '@/lib/decks'
import { NONE } from '@/components/DeckSelect'
import { MasteryBar } from '@/components/Topic'

const weekStartDay = { sunday: 0, monday: 1, saturday: 6 } as const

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
  const general = useQuery('settings.get', { section: 'general' })
  const goal = (useQuery('settings.get', { section: 'review' })?.['review.retention'] ??
    0.9) as number
  useEffect(() => {
    if (summary === null && (scope.deckId || scope.topicId)) saveView('stats.scope', {})
  }, [summary, scope])
  const weekStart = weekStartDay[(general?.['general.weekStart'] ?? 'monday') as 'monday']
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
        <History range={range} scope={shown} weekStart={weekStart} />
      </Card>
      {phone ? (
        <>
          <Card title={t('stats.forecast')} detail={t('stats.next14')}>
            <Forecast scope={shown} days={14} />
          </Card>
          <WeakestTopics range={range} phone />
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
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <ByDeck range={range} />
            <WeakestTopics range={range} />
          </div>
        </>
      )}
    </div>
  )
}

type Scope = { deckId?: string; topicId?: string }

function Header({ range, scope, phone }: { range: StatsRange; scope: Scope; phone: boolean }) {
  const t = useT()
  const { bus, exports } = useDevice()
  const decks = useQuery('deck.list', undefined) as DeckNode[] | undefined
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
  const today = useQuery('review.forecast.get', { days: 1 }, [minute], true)?.[0]?.date
  if (!summary || !today || !kept) return <div className="h-[112px]" />
  range = kept.range
  const change =
    summary.previousReviews === null || summary.previousReviews === 0
      ? null
      : summary.reviews / summary.previousReviews - 1
  const days = statsRangeDays(range, today)
  const perDay = days ? Math.round(summary.minutes / days) : null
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
      detail: perDay === null ? t('stats.allTime') : t('stats.perDay', { minutes: perDay }),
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
  const shown = phone ? [cells[0]!, cells[1]!, cells[2]!, cells[4]!] : cells
  return (
    <div
      className={cn(
        'grid gap-3',
        phone ? 'grid-cols-2' : 'grid-cols-[repeat(auto-fit,minmax(180px,1fr))]',
      )}
    >
      {shown.map((cell) => (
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
}

function History({
  range,
  scope,
  weekStart,
}: {
  range: StatsRange
  scope: Scope
  weekStart: number
}) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  // Another range or scope keeps the calendar shown (with its range) until the new one is read.
  const read = useQueryOrNull('stats.heatmap.get', { range, scope }, [minute], true)
  const kept = useLastAnswer(read === undefined ? undefined : { heat: read, range })
  const heat = kept?.heat
  const forecast = useQuery('review.forecast.get', { days: 1 }, [minute], true)
  const today = forecast?.[0]?.date
  if (!heat || !today || !kept) return <div className="h-[126px]" />
  range = kept.range
  // The range's days; all of them from the first review, at least a year's.
  const days =
    statsRangeDays(range, today) ?? Math.max(365, daysBetween(heat[0]?.date ?? today, today) + 1)
  return (
    <Heatmap
      counts={new Map(heat.map((day) => [day.date, day.count]))}
      start={addDay(today, -(days - 1))}
      today={today}
      weekStart={weekStart}
      label={(day, count) =>
        `${format.day(day, { day: 'numeric', month: 'short', year: 'numeric' })}: ${t('stats.reviewsCount', { count })}`
      }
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
        <Line
          values={values}
          goal={goal}
          min={Math.max(0, min)}
          max={Math.min(1, max)}
          title={(i) =>
            `${format.day(trend![i]!.start, { day: 'numeric', month: 'short' })}: ${
              values[i] === null ? '–' : format.percent(values[i]!, 1)
            }`
          }
        />
      )}
    </Card>
  )
}

/** The forecast for the scope, its last answer kept while another scope is read. */
function useForecast(scope: Scope, days: number) {
  return useLastAnswer(
    useQueryOrNull(
      'review.forecast.get',
      { days, ...(scope.deckId || scope.topicId ? { scope } : {}) },
      [useMinute()],
      true,
    ),
  )
}

function ForecastTotal({ scope }: { scope: Scope }) {
  const t = useT()
  const forecast = useForecast(scope, 30)
  if (!forecast) return null
  const total = forecast.reduce((sum, day) => sum + day.count, 0)
  return <>{t('stats.forecastTotal', { total, perDay: Math.round(total / 30) })}</>
}

function Forecast({ scope, days }: { scope: Scope; days: number }) {
  const t = useT()
  const format = useFormat()
  const forecast = useForecast(scope, days)
  if (!forecast) return <div style={{ height: 140 }} />
  return (
    <div className="flex flex-col gap-2">
      <Bars
        values={forecast.map((day) => day.count)}
        tone={(i) => (i === 0 ? 'accent' : i < 7 ? 'strong' : 'muted')}
        title={(i) =>
          `${format.day(forecast[i]!.date, { day: 'numeric', month: 'short' })}: ${t('stats.reviewsCount', { count: forecast[i]!.count })}`
        }
      />
      <div className="flex justify-between text-[11px] text-ink-4" dir="ltr">
        <span>{t('stats.today')}</span>
        <span>
          {format.day(addDay(forecast[0]!.date, Math.floor(days / 2)), {
            day: 'numeric',
            month: 'short',
          })}
        </span>
        <span>{format.day(forecast.at(-1)!.date, { day: 'numeric', month: 'short' })}</span>
      </div>
    </div>
  )
}

function TimeCard({ scope }: { scope: Scope }) {
  const t = useT()
  const format = useFormat()
  const time = useLastAnswer(
    useQueryOrNull('stats.time.get', { days: 14, scope }, [useMinute()], true),
  )
  const average = time ? Math.round(time.reduce((sum, day) => sum + day.minutes, 0) / 14) : 0
  return (
    <Card title={t('stats.time14')} detail={t('stats.average', { minutes: average })}>
      {time ? (
        <div className="flex flex-col gap-2">
          <Bars
            values={time.map((day) => day.minutes)}
            tone={() => 'strong'}
            title={(i) =>
              `${format.day(time[i]!.date, { day: 'numeric', month: 'short' })}: ${format.duration(time[i]!.minutes * 60_000)}`
            }
          />
          <div className="flex justify-between text-[11px] text-ink-4" dir="ltr">
            <span>{format.day(time[0]!.date, { day: 'numeric', month: 'short' })}</span>
            <span>{t('stats.today')}</span>
          </div>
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

function ByDeck({ range }: { range: StatsRange }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const rows = useLastAnswer(useQuery('stats.byDeck.get', { range }, [useMinute()], true))
  return (
    <Card title={t('stats.byDeck')}>
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[460px] text-[13px]">
          <thead className="border-b border-line-soft text-[11.5px] text-ink-4">
            <tr>
              <th className="px-5 py-2 text-start font-medium">{t('stats.col.deck')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('stats.col.reviews')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('stats.col.retention')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('stats.col.time')}</th>
              <th className="px-5 py-2 text-end font-medium">{t('stats.col.mature')}</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row) => (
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
                    row.retention !== null && row.retention < 0.9 && 'text-amber',
                  )}
                >
                  {row.retention === null ? '–' : format.percent(row.retention, 1)}
                </td>
                <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                  {format.duration(row.minutes * 60_000)}
                </td>
                <td className="px-5 py-2.5 text-end font-mono text-[12px]">
                  {format.percent(row.mature)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function WeakestTopics({ range, phone = false }: { range: StatsRange; phone?: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const rows = useLastAnswer(
    useQuery('stats.byTopic.get', { range, sort: 'weakest' }, [useMinute()], true),
  )
  const weakest = (rows ?? []).filter((row) => row.cards > 0).slice(0, 6)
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
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[380px] text-[13px]">
          <thead className="border-b border-line-soft text-[11.5px] text-ink-4">
            <tr>
              <th className="px-5 py-2 text-start font-medium">{t('stats.col.topic')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('stats.col.retention')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('stats.col.lapses')}</th>
              <th className="px-5 py-2 text-end font-medium">{t('stats.col.mastery')}</th>
            </tr>
          </thead>
          <tbody>
            {weakest.map((row) => (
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
                    row.retention !== null && row.retention < 0.9 && 'text-amber',
                  )}
                >
                  {row.retention === null ? '–' : format.percent(row.retention, 1)}
                </td>
                <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                  {format.number(row.lapses)}
                </td>
                <td className="px-5 py-2.5 text-end font-mono text-[12px]">
                  {format.percent(row.mastery / 100)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {weakest.length === 0 && (
          <p className="py-6 text-center text-[13px] text-ink-4">{t('stats.noTopics')}</p>
        )}
      </div>
    </Card>
  )
}
