import type { ReactNode } from 'react'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery, useQueryOrNull } from '@/lib/read/useQuery'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { Pending } from '@/components/panel/Pending'
import { useStatsFilter } from '../filter/useStatsFilter'

type Kpi = { label: string; value: ReactNode; detail: string; tone?: 'good' | 'warn' }

/** Five figures in a strip; on a phone four of them, two by two. */
export function StatsKpis() {
  const phone = usePhone()
  const cells = useKpis()
  if (!cells) return <Pending height={112} />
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

function useKpis(): Kpi[] | null {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const { range: wanted, scope, goal } = useStatsFilter()
  const read = useQueryOrNull('stats.summary.get', { range: wanted, scope }, [minute], true)
  // Keeps the numbers until the new ones arrive, so the cards don't empty and shift.
  const kept = useLastAnswer(read === undefined ? undefined : { summary: read, range: wanted })
  const streak = useQuery('review.streak.get', undefined, [minute], true)
  const summary = kept?.summary
  if (!summary || !kept) return null
  const { range } = kept
  const change =
    summary.previousReviews === null || summary.previousReviews === 0
      ? null
      : summary.reviews / summary.previousReviews - 1
  return [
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
}
