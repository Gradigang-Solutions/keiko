import { statsRangeDays, statsRanges, type StatsRange } from '@keiko/commands'
import { addDays, daysBetween } from '@keiko/core'
import { SelectItem } from '@keiko/ui-web/components/select'
import { cn } from '@keiko/ui-web/lib/utils'
import { Download } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useLastAnswer, useMinute, usePages, useQuery, useQueryOrNull } from '@/lib/read'
import { saveView, useView } from '@/lib/views'
import { BarSeries, LineSeries } from '@/components/Series'
import { Heatmap, Shares } from './charts'
import { SortHeader } from '@/components/table/SortHeader'
import { useSorting } from '@/components/table/useSorting'
import { flatDecks } from '@/lib/decks'
import { ShowMore } from '@/components/ShowMore'
import { AskAiButton } from '@/components/buttons/AskAiButton'
import { IconButton } from '@/components/buttons/IconButton'
import { TextLink } from '@/components/buttons/TextLink'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { NullableSelect } from '@/components/forms/select/NullableSelect'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { Pending } from '@/components/panel/Pending'
import { Section } from '@/components/panel/Section'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { TableHead } from '@/components/table/TableHead'
import { TopicRow } from '@/components/topics/TopicRow'
import { gradeColors } from '@/components/figures/gradeColors'

export function Stats() {
  const t = useT()
  const phone = usePhone()
  const range = useView('stats.range')
  const scope = useView('stats.scope')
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
    <Page layout={phone ? 'phone' : 'wide'} gap="tight" top="bar">
      <Header range={range} scope={shown} phone={phone} />
      <Kpis range={range} scope={shown} goal={goal} phone={phone} />
      <Panel as="section" pad="normal">
        <PanelTitle title={t('stats.history')} />
        <History range={range} scope={shown} />
      </Panel>
      {phone ? (
        <>
          <Panel as="section" pad="normal">
            <PanelTitle title={t('stats.forecast')} detail={t('stats.next14')} />
            <Forecast scope={shown} days={14} />
          </Panel>
          <ByTopic range={range} goal={goal} phone />
        </>
      ) : (
        <>
          <PanelGrid cols={2} at="lg">
            <RetentionCard range={range} scope={shown} goal={goal} />
            <Panel as="section" pad="normal">
              <PanelTitle title={t('stats.forecast30')} detail={<ForecastTotal scope={shown} />} />
              <Forecast scope={shown} days={30} />
            </Panel>
            <TimeCard scope={shown} />
            <AnswersCard range={range} scope={shown} />
          </PanelGrid>
          <ByDeck range={range} goal={goal} />
          <ByTopic range={range} goal={goal} />
        </>
      )}
    </Page>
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
  const setScope = ({ deckId, topicId }: Scope) =>
    saveView('stats.scope', { ...(deckId ? { deckId } : {}), ...(topicId ? { topicId } : {}) })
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
            'h-7 rounded-md px-3 text-ui font-medium text-ink-3 max-sm:flex-1',
            range === r && 'bg-surface text-ink-1 shadow-xs',
          )}
          onClick={() => saveView('stats.range', r)}
        >
          {t(`stats.short.${r}`)}
        </button>
      ))}
    </div>
  )
  const scopeControls = (
    <>
      <NullableSelect
        value={scope.deckId ?? null}
        onChange={(id) => setScope(id === null ? {} : { deckId: id })}
        none={t('stats.allDecks')}
        label={t('stats.deckScope')}
        size="sm"
        className="w-auto min-w-32"
      >
        {flatDecks(decks ?? []).map((d) => (
          <SelectItem key={d.id} value={d.id}>
            <span dir="auto">{d.path}</span>
          </SelectItem>
        ))}
      </NullableSelect>
      <NullableSelect
        value={scope.topicId ?? null}
        onChange={(id) => setScope(id === null ? {} : { topicId: id })}
        none={t('stats.allTopics')}
        label={t('stats.topicScope')}
        size="sm"
        className="w-auto min-w-32"
      >
        {(topics ?? []).map((x) => (
          <SelectItem key={x.id} value={x.id}>
            <span dir="auto" className="font-mono text-ui">
              {x.path}
            </span>
          </SelectItem>
        ))}
      </NullableSelect>
    </>
  )
  const what = deck ? deck.path : topic ? topic.path : t('stats.everything')
  return (
    <PageHeader
      title={t('screen.stats')}
      lead={<span dir="auto">{t('stats.subtitle', { range: rangeLabels[range], what })}</span>}
      actions={
        <>
          {scopeControls}
          {rangeControl}
          {askAi && (
            <AskAiButton
              className="max-sm:w-full"
              onClick={() =>
                askAi.explainStats(range, {
                  ...(scope.deckId ? { deckId: scope.deckId } : {}),
                  ...(scope.topicId ? { topicId: scope.topicId } : {}),
                })
              }
            >
              {t('stats.explain')}
            </AskAiButton>
          )}
          {!phone && (
            <IconButton label={t('stats.exportLog')} tone="normal" onClick={() => void exportLog()}>
              <Download />
            </IconButton>
          )}
        </>
      }
    />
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
  // Keeps the numbers until the new ones arrive, so the cards don't empty and shift.
  const kept = useLastAnswer(read === undefined ? undefined : { summary: read, range })
  const summary = kept?.summary
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  if (!summary || !kept) return <Pending height={112} />
  range = kept.range
  const change =
    summary.previousReviews === null || summary.previousReviews === 0
      ? null
      : summary.reviews / summary.previousReviews - 1
  const cells: { label: string; value: ReactNode; detail: string; tone?: 'good' | 'warn' }[] = [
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
        : { tone: summary.retention >= goal ? ('good' as const) : ('warn' as const) }),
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
      <PanelGrid cols={2} gap={3}>
        {[cells[0]!, cells[1]!, cells[2]!, cells[4]!].map((cell) => (
          <Metric
            key={cell.label}
            look="boxed"
            label={cell.label}
            value={cell.value}
            detail={cell.detail}
            {...(cell.tone ? { tone: cell.tone } : {})}
          />
        ))}
      </PanelGrid>
    )
  return (
    <MetricStrip columns={5}>
      {cells.map((cell) => (
        <Metric
          key={cell.label}
          size="fluid"
          label={cell.label}
          value={cell.value}
          detail={cell.detail}
          {...(cell.tone ? { tone: cell.tone } : {})}
        />
      ))}
    </MetricStrip>
  )
}

function History({ range, scope }: { range: StatsRange; scope: Scope }) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const read = useQueryOrNull('stats.heatmap.get', { range, scope }, [minute], true)
  const kept = useLastAnswer(read === undefined ? undefined : { heat: read, range })
  const heat = kept?.heat
  const study = useQuery('review.today.get', undefined, [minute], true)
  const today = study?.day
  if (!heat || !study || !today || !kept) return <Pending height={126} />
  range = kept.range
  const days =
    statsRangeDays(range, today) ?? Math.max(365, daysBetween(heat[0]?.date ?? today, today) + 1)
  const durations = new Map(heat.map((day) => [day.date, day.durationMs]))
  return (
    <Heatmap
      counts={new Map(heat.map((day) => [day.date, day.count]))}
      start={addDays(today, -(days - 1))}
      today={today}
      weekStart={study.weekStart}
      label={(day, count) => {
        const date = format.day(day, { day: 'numeric', month: 'short', year: 'numeric' })
        const reviews = t('stats.reviewsCount', { count })
        // At least a minute: a few quick answers don't read as none.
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
  const kept = useLastAnswer(read === undefined ? undefined : { trend: read, bucket: wanted })
  const trend = kept?.trend
  const bucket = kept?.bucket ?? wanted
  const values = (trend ?? []).map((point) => point.retention)
  const known = values.filter((v): v is number => v !== null)
  const min = Math.min(goal - 0.05, ...known.map((v) => Math.floor(v * 20) / 20))
  const max = Math.max(goal + 0.05, ...known.map((v) => Math.ceil(v * 20) / 20))
  return (
    <Panel as="section" pad="normal">
      <PanelTitle
        title={bucket === 'week' ? t('stats.retentionWeek') : t('stats.retentionMonth')}
        detail={t('stats.goalLine', { goal: format.percent(goal) })}
      />
      {known.length === 0 ? (
        <EmptyNote space="roomy">{t('stats.noRetention')}</EmptyNote>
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
    </Panel>
  )
}

function useForecast(scope: Scope, days: number) {
  const forecast = useLastAnswer(
    useQueryOrNull(
      'review.forecast.get',
      { days: days + 1, ...(scope.deckId || scope.topicId ? { scope } : {}) },
      [useMinute()],
      true,
    ),
  )
  return forecast
    ? { today: forecast.days[0]!.count, ahead: forecast.days.slice(1), totals: forecast.ahead }
    : forecast
}

function ForecastTotal({ scope }: { scope: Scope }) {
  const t = useT()
  const format = useFormat()
  const forecast = useForecast(scope, 30)
  if (!forecast) return null
  return (
    <>
      {t('stats.forecastTotal', {
        total: format.number(forecast.totals.total),
        perDay: format.number(forecast.totals.perDay),
      })}
    </>
  )
}

/** Today's backlog is a line above the chart, so it doesn't set the scale. */
function Forecast({ scope, days }: { scope: Scope; days: number }) {
  const t = useT()
  const format = useFormat()
  const forecast = useForecast(scope, days)
  // A topic has no queue.
  const queue = useQueryOrNull(
    'review.queue.get',
    scope.topicId ? null : { scope: scope.deckId ? { deckId: scope.deckId } : {} },
    [useMinute()],
    true,
  )
  if (!forecast) return <Pending height={164} />
  const due = format.number(forecast.today)
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ui text-ink-3">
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
  const read = useLastAnswer(
    useQueryOrNull('stats.time.get', { days: 14, scope }, [useMinute()], true),
  )
  const time = read?.days
  return (
    <Panel as="section" pad="normal">
      <PanelTitle
        title={t('stats.time14')}
        detail={t('stats.average', { minutes: read?.averageMinutes ?? 0 })}
      />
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
        <Pending height={140} />
      )}
    </Panel>
  )
}

function AnswersCard({ range, scope }: { range: StatsRange; scope: Scope }) {
  const t = useT()
  const answers = useLastAnswer(
    useQueryOrNull('stats.answers.get', { range, scope }, [useMinute()], true),
  )
  return (
    <Panel as="section" pad="normal">
      <PanelTitle title={t('stats.answers')} detail={t('stats.answersDetail')} />
      {answers && answers.total > 0 ? (
        <Shares
          rows={[
            {
              label: t('review.rating.again'),
              share: answers.again,
              color: gradeColors.again.fill,
            },
            { label: t('review.rating.hard'), share: answers.hard, color: gradeColors.hard.fill },
            { label: t('review.rating.good'), share: answers.good, color: gradeColors.good.fill },
            { label: t('review.rating.easy'), share: answers.easy, color: gradeColors.easy.fill },
          ]}
        />
      ) : (
        <EmptyNote space="roomy">{t('stats.noAnswers')}</EmptyNote>
      )}
    </Panel>
  )
}

const TABLE_HEIGHT = 480

function ByDeck({ range, goal }: { range: StatsRange; goal: number }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const { sort, toggle } = useSorting(
    { deck: false, reviews: true, retention: true, time: true, mature: true },
    { by: 'reviews', descending: true },
  )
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
    <Panel as="section" pad="normal">
      <PanelTitle title={t('stats.byDeck')} />
      <DataTable
        framed={false}
        minWidth={460}
        maxHeight={TABLE_HEIGHT}
        footer={pages && <ShowMore pages={pages} />}
      >
        <TableHead>
          <tr>
            {header('deck', t('stats.col.deck'), 'px-5 text-start')}
            {header('reviews', t('stats.col.reviews'), 'px-3 text-end')}
            {header('retention', t('stats.col.retention'), 'px-3 text-end')}
            {header('time', t('stats.col.time'), 'px-3 text-end')}
            {header('mature', t('stats.col.mature'), 'px-5 text-end')}
          </tr>
        </TableHead>
        <tbody>
          {sorted.map((row) => (
            <ListRow
              as="tr"
              key={row.deckId}
              onClick={() => run('nav.deck.open', { deckId: row.deckId })}
            >
              <td dir="auto" className="px-5 py-2.5">
                {row.path.split('::').join(' · ')}
              </td>
              <NumberCell>{format.number(row.reviews)}</NumberCell>
              <NumberCell warn={row.retention !== null && row.retention < goal}>
                {row.retention === null ? '–' : format.percent(row.retention, 1)}
              </NumberCell>
              <NumberCell nowrap>{format.duration(row.minutes * 60_000)}</NumberCell>
              <NumberCell edge>{format.percent(row.matureShare)}</NumberCell>
            </ListRow>
          ))}
        </tbody>
      </DataTable>
    </Panel>
  )
}

const deckSorts = {
  deck: 'name',
  reviews: 'reviews',
  retention: 'retention',
  time: 'minutes',
  mature: 'mature',
} as const

const topicSorts = {
  topic: 'name',
  retention: 'retention',
  again: 'again',
  mastery: 'weakest',
} as const

const PHONE_WEAKEST = 6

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
  const run = useRun()
  const { sort, toggle } = useSorting(
    { topic: false, retention: true, again: true, mastery: true },
    { by: 'mastery', descending: false },
  )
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
  const open = (topicId: string) => run('nav.topic.open', { topicId })
  if (phone) {
    return (
      <Section title={t('stats.weakestTopics')} heading="label">
        <Panel as="ul" clip="hidden">
          {weakest.map((row) => (
            <TopicRow
              key={row.topicId}
              name={row.path}
              mastery={row.mastery}
              chevron={false}
              onOpen={() => open(row.topicId)}
            />
          ))}
        </Panel>
      </Section>
    )
  }
  return (
    <Panel as="section" pad="normal">
      <PanelTitle
        title={t('stats.byTopic')}
        detail={
          <TextLink size="meta" onClick={() => run('nav.topics.open')}>
            {t('stats.allTopicsLink')}
          </TextLink>
        }
      />
      <DataTable
        framed={false}
        minWidth={380}
        maxHeight={TABLE_HEIGHT}
        footer={
          pages && (
            <>
              <ShowMore pages={pages} />
              {pages.total === 0 && <EmptyNote>{t('stats.noTopics')}</EmptyNote>}
            </>
          )
        }
      >
        <TableHead>
          <tr>
            {header('topic', t('stats.col.topic'), 'px-5 text-start')}
            {header('retention', t('stats.col.retention'), 'px-3 text-end')}
            {header('again', t('stats.col.again'), 'px-3 text-end')}
            {header('mastery', t('stats.col.mastery'), 'px-5 text-end')}
          </tr>
        </TableHead>
        <tbody>
          {sorted.map((row) => (
            <ListRow as="tr" key={row.topicId} onClick={() => open(row.topicId)}>
              <td dir="auto" className="px-5 py-2.5 font-mono text-ui">
                {row.path}
              </td>
              <NumberCell warn={row.retention !== null && row.retention < goal}>
                {row.retention === null ? '–' : format.percent(row.retention, 1)}
              </NumberCell>
              <NumberCell>{format.number(row.again)}</NumberCell>
              <NumberCell edge>{format.percent(row.mastery / 100)}</NumberCell>
            </ListRow>
          ))}
        </tbody>
      </DataTable>
    </Panel>
  )
}
