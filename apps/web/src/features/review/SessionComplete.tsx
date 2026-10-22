import { CommandKeys } from '@/components/CommandKeys'
import type { ReviewRating, ReviewScope } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowLeft, Check, X } from 'lucide-react'
import { useEffect } from 'react'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQueries, useQuery, useQueryOrNull, useSettingValue } from '@/lib/read'
import { Button } from '@keiko/ui-web/components/button'
import { usePhone } from '@/lib/phone'
import { useScreenKeys } from '@/lib/shortcuts'
import { PreviewChip, SessionBar } from './Review'
import { WeekStrip } from '@/components/WeekStrip'
import { ColorDot } from '@/components/controls/ColorDot'
import { AskAiButton } from '@/components/buttons/AskAiButton'
import { IconButton } from '@/components/buttons/IconButton'
import { LegendItem } from '@/components/figures/LegendItem'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { StackedMeter } from '@/components/figures/StackedMeter'
import { FullScreen } from '@/components/page/FullScreen'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelRow } from '@/components/panel/PanelRow'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { ChevronForward } from '@/components/rows/ChevronForward'

const gradeColors: Record<ReviewRating, string> = {
  again: 'bg-red',
  hard: 'bg-brown',
  good: 'bg-brand',
  easy: 'bg-green',
}

function useScopeLabel(scope: ReviewScope | undefined): string | undefined {
  const t = useT()
  const name = useQueries(
    async (ask) => {
      const entity =
        scope?.kind === 'deck'
          ? { kind: 'deck', id: scope.deckId }
          : scope?.kind === 'topic'
            ? { kind: 'topic', id: scope.topicId }
            : null
      return entity ? (await ask('entity.names.get', { entities: [entity] }))[0] : null
    },
    [JSON.stringify(scope)],
  )
  if (!scope) return undefined
  if (scope.kind === 'all') return t('review.allDecks')
  if (scope.kind === 'search') return scope.query
  return name ?? undefined
}

export function DoneBar({
  label,
  preview,
  onHome,
}: {
  label?: string | undefined
  preview?: boolean
  onHome: () => void
}) {
  const t = useT()
  const phone = usePhone()
  useScreenKeys('review', { 'review.end': onHome })
  return (
    <SessionBar
      start={
        phone ? (
          <IconButton
            label={t('review.home')}
            size="lg"
            shape="round"
            tone="normal"
            className="-ms-2"
            onClick={onHome}
          >
            <X className="size-5" />
          </IconButton>
        ) : (
          <button
            type="button"
            onClick={onHome}
            className="inline-flex h-8 items-center gap-1.5 rounded-md ps-2 pe-2.5 text-ui font-medium text-ink-2 hover:bg-pane"
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" />
            {t('review.home')}
            <CommandKeys id="review.end" />
          </button>
        )
      }
      center={
        label && (
          <span dir="auto" className="max-w-xs truncate text-ui text-ink-3">
            {label}
          </span>
        )
      }
      end={preview ? <PreviewChip /> : undefined}
    />
  )
}

export function SessionComplete({
  sessionId,
  open,
  nextDueAt,
}: {
  sessionId: string
  open: boolean
  nextDueAt: number | null
}) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const { bus } = useDevice()
  const run = useRun()
  const summary = useQueryOrNull('review.session.get', { sessionId })
  const session = useQuery('review.session.state.get', { sessionId })
  const label = useScopeLabel(session?.scope)
  const forNow = open && nextDueAt !== null
  const askAi = useAskAi()

  useEffect(() => {
    // Ends so sync can run.
    if (open && nextDueAt === null) {
      run('review.end', { sessionId })
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once the session is complete
  }, [open, nextDueAt, sessionId])
  useEffect(() => {
    if (summary === null) run('nav.home.open')
  }, [summary, run])

  const home = async () => {
    try {
      if (open) await bus.execute('review.end', { sessionId })
      await bus.execute('nav.home.open')
    } catch (error) {
      reportFailure(t, error)
    }
  }

  return (
    <FullScreen>
      <DoneBar
        label={label}
        preview={session?.custom?.reschedule === false}
        onHome={() => void home()}
      />
      <div className="flex flex-1 justify-center overflow-y-auto px-4 pt-8 pb-safe-page sm:px-6 sm:pt-12 sm:pb-16">
        {summary && (
          <div className="flex h-fit w-full max-w-review flex-col gap-5.5">
            <div className="flex shrink-0 flex-col items-center gap-3 text-center">
              <span className="flex size-[52px] items-center justify-center rounded-full bg-brand text-on-brand">
                <Check className="size-6" />
              </span>
              <PageHeader
                size="display"
                title={t(forNow ? 'review.forNowTitle' : 'review.completeTitle')}
                lead={
                  <>
                    {t('review.completeBody', {
                      cards: summary.answers,
                      minutes: Math.max(1, Math.round(summary.durationMs / 60_000)),
                    })}{' '}
                    {forNow
                      ? t('review.forNowBody', { wait: format.wait(nextDueAt - Date.now()) })
                      : !session?.custom && t('review.completeEverything')}
                  </>
                }
              />
            </div>
            <Summary summary={summary} />
            <PanelRow>
              <Slipped slipped={summary.slipped} phone={phone} />
              <ThisWeek />
            </PanelRow>
            {askAi && (
              <div className="flex justify-center">
                <AskAiButton
                  size="md"
                  className="max-sm:w-full"
                  onClick={() => askAi.analyzeSession(summary)}
                >
                  {t('review.analyze')}
                </AskAiButton>
              </div>
            )}
            {phone && (
              <Button className="h-11 w-full shrink-0" onClick={() => void home()}>
                {t('review.done')}
              </Button>
            )}
          </div>
        )}
      </div>
    </FullScreen>
  )
}

interface SessionSummary {
  retention: number | null
  learned: number
  stillLearning: number
  grades: Record<ReviewRating, number>
  slipped: { topicId: string; path: string; lapses: number }[]
}

function Summary({ summary }: { summary: SessionSummary }) {
  const t = useT()
  const format = useFormat()
  const goal = useSettingValue('review.retention')
  const streak = useQuery('review.streak.get', undefined)
  const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy']
  const graded = ratings.reduce((n, r) => n + summary.grades[r], 0)
  return (
    <Panel as="section" clip="hidden" className="shrink-0">
      <MetricStrip columns={3} framed={false}>
        <Metric
          label={t('review.retention')}
          value={summary.retention === null ? '-' : format.percent(summary.retention, 1)}
          tone={
            summary.retention !== null && goal !== undefined && summary.retention >= goal
              ? 'good'
              : 'normal'
          }
          detail={goal !== undefined && t('review.retentionGoal', { goal: format.percent(goal) })}
        />
        <Metric
          label={t('review.learned')}
          value={format.number(summary.learned)}
          detail={
            summary.stillLearning > 0 && t('review.stillLearning', { count: summary.stillLearning })
          }
        />
        <Metric
          label={t('review.streak')}
          value={streak ? t('review.streakDays', { count: streak.current }) : '-'}
        />
      </MetricStrip>
      {graded > 0 && (
        <div className="flex flex-col gap-2.5 border-t border-line-soft px-4.5 pt-3.5 pb-4">
          <StackedMeter
            segments={ratings.map((r) => ({
              key: r,
              value: summary.grades[r],
              className: gradeColors[r],
            }))}
          />
          <div className="flex flex-wrap gap-3.5 text-meta text-ink-3">
            {ratings.map((r) => (
              <LegendItem
                key={r}
                swatch={gradeColors[r]}
                label={t(`review.rating.${r}`)}
                value={format.percent(summary.grades[r] / graded)}
              />
            ))}
          </div>
        </div>
      )}
    </Panel>
  )
}

function Slipped({ slipped, phone }: { slipped: SessionSummary['slipped']; phone: boolean }) {
  const t = useT()
  const run = useRun()
  if (slipped.length === 0) return null
  return (
    <Panel clip="hidden" className="flex min-w-[260px] flex-[1.3] flex-col">
      <div className="shrink-0 px-3.5 pt-3 pb-1.5">
        <PanelTitle size="ui" title={t('review.slipped')} />
      </div>
      <div className={cn(phone && 'max-h-[min(40dvh,184px)] overflow-y-auto')}>
        {slipped.map((topic) => (
          <button
            key={topic.topicId}
            type="button"
            onClick={() => run('nav.topic.open', { topicId: topic.topicId })}
            className="flex w-full items-center gap-2.5 border-line-soft px-3.5 py-2.5 text-start not-first:border-t hover:bg-pane"
          >
            <ColorDot color="var(--ink-4)" size={2} shape="square" />
            <span dir="auto" className="truncate font-mono text-ui">
              {topic.path}
            </span>
            <span className="ms-auto shrink-0 text-ui text-amber">
              {t('review.lapses', { count: topic.lapses })}
            </span>
            <ChevronForward />
          </button>
        ))}
      </div>
    </Panel>
  )
}

function ThisWeek() {
  const t = useT()
  const streak = useQuery('review.streak.get', undefined)
  const forecast = useQuery('review.forecast.get', { days: 2 })
  const tomorrow = forecast?.days[1]?.count
  return (
    <Panel pad="compact" className="min-w-[220px] flex-1">
      <PanelTitle size="ui" title={t('review.thisWeek')} />
      {streak && <WeekStrip week={streak.week} />}
      {tomorrow !== undefined && (
        <span className="text-ui text-ink-3">{t('review.tomorrow', { cards: tomorrow })}</span>
      )}
    </Panel>
  )
}
