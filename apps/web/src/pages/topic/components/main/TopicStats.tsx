import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { Metric } from '@/shared/ui/figures/Metric'
import { MetricStrip } from '@/shared/ui/figures/MetricStrip'
import { PanelGrid } from '@/shared/ui/panel/PanelGrid'
import { masteryTone } from '@/features/topics'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery, useQueryOrNull } from '@/shared/hooks/read/useQuery'
import type { Topic } from '../../hooks/useTopic'
import { MasteryStates } from './MasteryStates'

type Cell = { label: string; value: ReactNode; detail: ReactNode; wide?: boolean }

export function TopicStats({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const cells = useCells(topic)
  if (phone) {
    return (
      <PanelGrid cols={2} gap={3}>
        {cells.map((cell) => (
          <Metric
            key={cell.label}
            look="boxed"
            size="title"
            label={cell.label}
            value={cell.value}
            detail={cell.detail}
            className={cn(cell.wide && 'col-span-2')}
          />
        ))}
      </PanelGrid>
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

function useCells(topic: Topic): Cell[] {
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
      detail: <MasteryStates states={topic.states} />,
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
