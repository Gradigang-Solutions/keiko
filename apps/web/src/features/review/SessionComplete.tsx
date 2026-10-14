import type { ReviewRating, ReviewScope } from '@keiko/core'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from 'cn'
import { ArrowLeft, Check, ChevronRight, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery, useQueryOrNull, useRead } from '@/lib/read'
import { Button } from '@keiko/ui-web/components/button'
import { usePhone } from '@/lib/phone'
import { useScreenKeys } from '@/lib/shortcuts'
import { PreviewChip, SessionBar } from './Review'

const gradeColors: Record<ReviewRating, string> = {
  again: 'bg-red',
  hard: 'bg-brown',
  good: 'bg-brand',
  easy: 'bg-green',
}

/** What a session covers, as its bar names it. */
export function useScopeLabel(scope: ReviewScope | undefined): string | undefined {
  const t = useT()
  const name = useRead(
    async ({ synced }) => {
      if (scope?.kind === 'deck') return (await synced.get('decks', scope.deckId))?.name ?? null
      if (scope?.kind === 'topic') return (await synced.get('topics', scope.topicId))?.path ?? null
      return null
    },
    [JSON.stringify(scope)],
  )
  if (!scope) return undefined
  if (scope.kind === 'all') return t('review.allDecks')
  if (scope.kind === 'search') return scope.query
  return name ?? undefined
}

/** The bar of a screen after a session: back Home (Esc), and what the session covered. */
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
          <button
            type="button"
            aria-label={t('review.home')}
            onClick={onHome}
            className="-ms-2 flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-pane"
          >
            <X className="size-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onHome}
            className="inline-flex h-8 items-center gap-1.5 rounded-md ps-2 pe-2.5 text-[13px] font-medium text-ink-2 hover:bg-pane"
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" />
            {t('review.home')}
            <Kbd>Esc</Kbd>
          </button>
        )
      }
      center={
        label && (
          <span dir="auto" className="max-w-[320px] truncate text-[13px] text-ink-3">
            {label}
          </span>
        )
      }
      end={preview ? <PreviewChip /> : undefined}
    />
  )
}

/**
 * A session that ended (02e): what it did, what slipped, the week. `open` while the session is
 * still open: complete, it ends here; done for now (`nextDueAt`), it stays open, so learning
 * cards come back in it once due.
 */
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
  const summary = useQueryOrNull('review.session.get', { sessionId })
  const session = useRead(
    async ({ local }) => (await local.get('sessions', sessionId)) ?? null,
    [sessionId],
  )
  const label = useScopeLabel(session?.scope)
  const forNow = open && nextDueAt !== null

  useEffect(() => {
    // Everything done: the session ends, so sync can run.
    if (open && nextDueAt === null) {
      bus.execute('review.end', { sessionId }).catch((error: unknown) => reportFailure(t, error))
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once the session is complete
  }, [open, nextDueAt, sessionId])
  useEffect(() => {
    // A session that never graded a card has nothing to show.
    if (summary === null) bus.execute('nav.home.open').catch(console.error)
  }, [summary, bus])

  const home = async () => {
    try {
      if (open) await bus.execute('review.end', { sessionId })
      await bus.execute('nav.home.open')
    } catch (error) {
      reportFailure(t, error)
    }
  }

  return (
    <div className="flex h-dvh px-[max(env(safe-area-inset-left),env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] flex-col overflow-hidden bg-paper">
      <DoneBar
        label={label}
        preview={session?.custom?.reschedule === false}
        onHome={() => void home()}
      />
      <div className="flex flex-1 justify-center overflow-y-auto px-4 pt-8 pb-[max(env(safe-area-inset-bottom),2rem)] sm:px-6 sm:pt-12 sm:pb-16">
        {summary && (
          <div className="flex h-fit w-full max-w-[640px] flex-col gap-[22px]">
            <div className="flex shrink-0 flex-col items-center gap-3 text-center">
              <span className="flex size-[52px] items-center justify-center rounded-full bg-brand text-white">
                <Check className="size-6" />
              </span>
              <h1 className="font-serif text-[32px] font-normal tracking-[-0.02em] sm:text-[38px]">
                {t(forNow ? 'review.forNowTitle' : 'review.completeTitle')}
              </h1>
              <p className="text-[15px] text-ink-3">
                {t('review.completeBody', {
                  cards: summary.cards,
                  minutes: Math.max(1, Math.round(summary.durationMs / 60_000)),
                })}{' '}
                {forNow
                  ? t('review.forNowBody', { wait: format.wait(nextDueAt - Date.now()) })
                  : !session?.custom && t('review.completeEverything')}
              </p>
            </div>
            <Summary summary={summary} />
            <section className="flex flex-wrap gap-3.5">
              <Slipped slipped={summary.slipped} phone={phone} />
              <ThisWeek />
            </section>
            {phone && (
              <Button className="h-11 w-full shrink-0" onClick={() => void home()}>
                {t('review.done')}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

interface SessionSummary {
  retention: number | null
  learned: number
  stillLearning: number
  grades: Record<ReviewRating, number>
  slipped: { topicId: string; path: string; lapses: number }[]
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string
  value: ReactNode
  note?: ReactNode
  tone?: string | undefined
}) {
  return (
    <div className="flex flex-1 flex-col gap-1 border-line-soft px-[18px] py-4 not-first:border-s">
      <span className="text-[12.5px] text-ink-3">{label}</span>
      <span className={`text-2xl font-medium tracking-[-0.02em] ${tone ?? 'text-ink-1'}`}>
        {value}
      </span>
      {note && <span className="text-[12px] text-ink-4">{note}</span>}
    </div>
  )
}

/** Retention against the goal, new cards learned, the streak, and the grades given. */
function Summary({ summary }: { summary: SessionSummary }) {
  const t = useT()
  const format = useFormat()
  const goal = useRead(({ settings }) => settings.get('review.retention'), [])
  const streak = useQuery('review.streak.get', undefined)
  const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy']
  const graded = ratings.reduce((n, r) => n + summary.grades[r], 0)
  return (
    <section className="shrink-0 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex">
        <Stat
          label={t('review.retention')}
          value={summary.retention === null ? '—' : format.percent(summary.retention, 1)}
          tone={
            summary.retention !== null && goal !== undefined && summary.retention >= goal
              ? 'text-green'
              : undefined
          }
          note={goal !== undefined && t('review.retentionGoal', { goal: format.percent(goal) })}
        />
        <Stat
          label={t('review.learned')}
          value={format.number(summary.learned)}
          note={
            summary.stillLearning > 0 && t('review.stillLearning', { count: summary.stillLearning })
          }
        />
        <Stat
          label={t('review.streak')}
          value={streak ? t('review.streakDays', { count: streak.current }) : '—'}
        />
      </div>
      {graded > 0 && (
        <div className="flex flex-col gap-2.5 border-t border-line-soft px-[18px] pt-3.5 pb-4">
          <div className="flex h-2 gap-0.5 overflow-hidden rounded">
            {ratings.map((r) =>
              summary.grades[r] ? (
                <span key={r} className={gradeColors[r]} style={{ flex: summary.grades[r] }} />
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap gap-3.5 text-[12px] text-ink-3">
            {ratings.map((r) => (
              <span key={r} className="inline-flex items-center gap-1.5">
                <span className={`size-2 rounded-[2px] ${gradeColors[r]}`} />
                {t(`review.rating.${r}`)}
                <b className="font-mono font-medium text-ink-1">
                  {format.percent(summary.grades[r] / graded)}
                </b>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

/**
 * The topics the session's lapses were in; each opens its page. On a phone they scroll past
 * about four, so the rest of the screen keeps its place.
 */
function Slipped({ slipped, phone }: { slipped: SessionSummary['slipped']; phone: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  if (slipped.length === 0) return null
  return (
    <div className="flex min-w-[260px] flex-[1.3] flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <div className="shrink-0 px-3.5 pt-3 pb-1.5 text-[13px] font-semibold">
        {t('review.slipped')}
      </div>
      <div className={cn(phone && 'max-h-[min(40dvh,184px)] overflow-y-auto')}>
        {slipped.map((topic) => (
          <button
            key={topic.topicId}
            type="button"
            onClick={() =>
              void bus.execute('nav.topic.open', { topicId: topic.topicId }).catch(console.error)
            }
            className="flex w-full items-center gap-2.5 border-line-soft px-3.5 py-2.5 text-start not-first:border-t hover:bg-pane"
          >
            <span className="size-2 rounded-[2px] bg-ink-4" />
            <span dir="auto" className="truncate font-mono text-[13px]">
              {topic.path}
            </span>
            <span className="ms-auto shrink-0 text-[12.5px] text-amber">
              {t('review.lapses', { count: topic.lapses })}
            </span>
            <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />
          </button>
        ))}
      </div>
    </div>
  )
}

/** The week's studied days, and tomorrow's cards. */
function ThisWeek() {
  const t = useT()
  const streak = useQuery('review.streak.get', undefined)
  const forecast = useQuery('review.forecast.get', { days: 2 })
  const tomorrow = forecast?.[1]?.count
  return (
    <div className="flex min-w-[220px] flex-1 flex-col gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3">
      <span className="text-[13px] font-semibold">{t('review.thisWeek')}</span>
      {streak && <WeekStrip week={streak.week} />}
      {tomorrow !== undefined && (
        <span className="text-[12.5px] text-ink-3">
          {t('review.tomorrow', { cards: tomorrow })}
        </span>
      )}
    </div>
  )
}

/** The week's days, studied ones ticked; the week starts on the day the settings say. */
export function WeekStrip({ week, today }: { week: readonly boolean[]; today?: number }) {
  const format = useFormat()
  const weekStart = useRead(({ settings }) => settings.get('general.weekStart'), [])
  const first = { monday: 1, sunday: 0, saturday: 6 }[weekStart ?? 'monday']
  // 2026-10-04 was a Sunday: weekday names from a known week.
  const name = (i: number) =>
    format.day(`2026-10-${String(4 + ((first + i) % 7)).padStart(2, '0')}`, { weekday: 'narrow' })
  return (
    <div className="flex gap-1.5">
      {week.map((studied, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-[5px]">
          <div
            className={
              studied
                ? 'flex h-[22px] w-full items-center justify-center rounded-[5px] bg-brand-soft text-brand-text'
                : i === today
                  ? 'h-[22px] w-full rounded-[5px] border-[1.5px] border-dashed border-brand bg-surface'
                  : 'h-[22px] w-full rounded-[5px] bg-sidebar'
            }
          >
            {studied && <Check className="size-3" />}
          </div>
          <span className="text-[10.5px] text-ink-4">{name(i)}</span>
        </div>
      ))}
    </div>
  )
}
