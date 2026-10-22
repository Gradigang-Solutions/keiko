import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { masteryTone } from '@/components/topics/masteryTone'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useQuery, useQueryOrNull } from '@/lib/read/useQuery'
import type { Topic } from '../useTopic'
import { MasteryStates } from './MasteryStates'

type Cell = { label: string; value: ReactNode; detail: ReactNode; wide?: boolean }

/** The topic's figures: a strip on wide screens, cards scrolling sideways on phone. */
export function TopicStats({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const cells = useCells(topic, phone)
  if (phone) {
    return (
      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1">
        {cells.map((cell) => (
          <div
            key={cell.label}
            className="flex w-[132px] shrink-0 snap-start flex-col gap-1 rounded-xl border border-line bg-surface p-3"
          >
            <span className="text-meta text-ink-3">{cell.label}</span>
            <span className="text-title font-semibold">{cell.value}</span>
            <span className="truncate text-caption text-ink-4">{cell.detail}</span>
          </div>
        ))}
      </div>
    )
  }
  return (
    <MetricStrip>
      {cells.map((cell) => (
        <Metric
          key={cell.label}
          label={cell.label}
          value={cell.value}
          detail={cell.detail}
          className={cn(cell.wide && 'min-w-[260px]! flex-[2_1_260px]!')}
        />
      ))}
    </MetricStrip>
  )
}

function useCells(topic: Topic, phone: boolean): Cell[] {
  const t = useT()
  const format = useFormat()
  const scope = { topicId: topic.id }
  // Null: the topic just went (merged, deleted) and the page is leaving.
  const month = useQueryOrNull('stats.summary.get', { range: '1m', scope })
  const ever = useQueryOrNull('stats.summary.get', { range: 'all', scope })
  const goal = useQuery('settings.get', { section: 'review' })?.['review.retention']
  const tone = masteryTone(topic.mastery)
  const change = topic.mastery - topic.masteryWeekAgo
  return [
    {
      label: t('topic.mastery'),
      value:
        topic.cards === 0 ? (
          '–'
        ) : (
          <span className="flex items-baseline gap-2">
            <span className={tone.text}>{format.percent(topic.mastery / 100)}</span>
            {change !== 0 && (
              <span className="text-ui font-normal text-ink-4">
                {t('topic.masteryWeek', { change: `${change > 0 ? '+' : '−'}${Math.abs(change)}` })}
              </span>
            )}
          </span>
        ),
      detail: phone ? null : <MasteryStates states={topic.states} />,
      wide: true,
    },
    {
      label: t('topic.retention'),
      value: month?.retention == null ? '–' : format.percent(month.retention),
      detail:
        goal === undefined
          ? null
          : t('topic.retentionGoal', { goal: format.percent(goal as number) }),
    },
    {
      label: t('topic.cards'),
      value: format.number(topic.cards),
      detail: t('topic.inDecks', { count: topic.decks.length }),
    },
    {
      label: t('topic.dueToday'),
      value: format.number(topic.due),
      detail: t('topic.informational'),
    },
    {
      label: t('topic.timeStudied'),
      value: ever ? format.duration(ever.minutes * 60_000) : '–',
      detail: t('topic.allTime'),
    },
  ]
}
