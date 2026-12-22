import type { StatsFigure } from '@keiko/commands'
import { useStatsFilter } from '@/features/stats'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery, useQueryOrNull } from '@/shared/hooks/read/useQuery'

export interface Figure {
  label: string
  value: string
  detail: string
  tone?: 'good' | 'warn'
}

export function useFigures(): Record<StatsFigure, Figure> | null {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const { range: wanted, scope, goal } = useStatsFilter()
  const read = useQueryOrNull('stats.summary.get', { range: wanted, scope }, [minute], true)
  const kept = useLastAnswer(read === undefined ? undefined : { summary: read, range: wanted })
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  const summary = kept?.summary
  if (!summary || !kept) return null
  const { range } = kept
  const change = summary.previousReviews ? summary.reviews / summary.previousReviews - 1 : null
  return {
    reviews: {
      label: t('stats.reviews'),
      value: format.number(summary.reviews),
      detail:
        change === null
          ? t(`stats.range.${range}`)
          : t('stats.change', { change: `${change >= 0 ? '+' : ''}${format.percent(change)}` }),
    },
    retention: {
      label: t('stats.retention'),
      value: summary.retention === null ? '–' : format.percent(summary.retention, 1),
      detail: t('stats.goal', { goal: format.percent(goal) }),
      ...(summary.retention === null ? {} : { tone: summary.retention >= goal ? 'good' : 'warn' }),
    },
    time: {
      label: t('stats.time'),
      value: format.duration(summary.minutes * 60_000),
      detail: t('stats.perDay', { minutes: summary.minutesPerDay }),
    },
    learned: {
      label: t('stats.learned'),
      value: format.number(summary.learned),
      detail: t('stats.mature', { count: summary.mature }),
    },
    streak: {
      label: t('stats.streak'),
      value: t('stats.days', { count: summary.streak }),
      detail: t('stats.best', { count: streak?.best ?? summary.streak }),
    },
  }
}
