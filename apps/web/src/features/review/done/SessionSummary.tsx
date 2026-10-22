import type { ReviewRating } from '@keiko/core'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useSettingValue } from '@/lib/read/useSettingValue'
import { gradeColors } from '@/components/figures/gradeColors'
import { LegendItem } from '@/components/figures/LegendItem'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { StackedMeter } from '@/components/figures/StackedMeter'
import { Panel } from '@/components/panel/Panel'

const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy']

/** Retention against the goal, cards learned, the streak, and how the answers split. */
export function SessionSummary({
  summary,
}: {
  summary: {
    retention: number | null
    learned: number
    stillLearning: number
    grades: Record<ReviewRating, number>
  }
}) {
  const t = useT()
  const format = useFormat()
  const goal = useSettingValue('review.retention')
  const streak = useQuery('review.streak.get', undefined)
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
              className: gradeColors[r].fill,
            }))}
          />
          <div className="flex flex-wrap gap-3.5 text-meta text-ink-3">
            {ratings.map((r) => (
              <LegendItem
                key={r}
                swatch={gradeColors[r].fill}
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
