import type { ReviewScope } from '@keiko/core'
import { useEffect } from 'react'
import { useAskAi } from '@/features/ai'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { useQuery, useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { WeekStrip } from '@/shared/ui/charts/WeekStrip'
import { AskAiButton } from '@/features/ai'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelRow } from '@/shared/ui/panel/PanelRow'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'
import { DoneScreen } from '@/features/review'
import { SessionSummary } from './SessionSummary'
import { SlippedTopics } from './SlippedTopics'

/** The session's summary; a session with nothing left ends here, so sync can run. */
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
  const { bus } = useDevice()
  const run = useRun()
  const summary = useQueryOrNull('review.session.get', { sessionId })
  const session = useQuery('review.session.state.get', { sessionId })
  const label = useScopeLabel(session?.scope)
  const forNow = open && nextDueAt !== null
  const askAi = useAskAi()

  useEffect(() => {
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
    <DoneScreen
      kind="complete"
      label={label}
      preview={session?.custom?.reschedule === false}
      onHome={() => void home()}
      head={
        summary
          ? {
              title: t(forNow ? 'review.forNowTitle' : 'review.completeTitle'),
              lead: (
                <>
                  {t('review.completeBody', {
                    cards: summary.answers,
                    minutes: Math.max(1, Math.round(summary.durationMs / 60_000)),
                  })}{' '}
                  {forNow
                    ? t('review.forNowBody', { wait: format.wait(nextDueAt - Date.now()) })
                    : !session?.custom && t('review.completeEverything')}
                </>
              ),
            }
          : null
      }
    >
      {summary && (
        <>
          <SessionSummary summary={summary} />
          <PanelRow>
            <SlippedTopics slipped={summary.slipped} />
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
        </>
      )}
    </DoneScreen>
  )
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

function ThisWeek() {
  const t = useT()
  const streak = useQuery('review.streak.get', undefined)
  const today = useQuery('review.today.get', undefined)
  const forecast = useQuery('review.forecast.get', { days: 2 })
  const tomorrow = forecast?.days[1]?.count
  return (
    <Panel pad="compact" className="min-w-[220px] flex-1">
      <PanelTitle size="ui" title={t('review.thisWeek')} />
      {streak && today && <WeekStrip week={streak.week} today={today} />}
      {tomorrow !== undefined && (
        <span className="text-ui text-ink-3">{t('review.tomorrow', { cards: tomorrow })}</span>
      )}
    </Panel>
  )
}
