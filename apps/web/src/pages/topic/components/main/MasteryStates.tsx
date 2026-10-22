import { StackedMeter } from '@/shared/ui/figures/StackedMeter'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Topic } from '../../hooks/useTopic'

export function MasteryStates({ states }: { states: Topic['states'] }) {
  const t = useT()
  const format = useFormat()
  const parts = [
    { key: 'mature', value: states.mature, className: 'bg-green' },
    { key: 'young', value: states.young, className: 'bg-green/45' },
    { key: 'learning', value: states.learning, className: 'bg-amber' },
    { key: 'new', value: states.new, className: 'bg-brand' },
  ] as const
  return (
    <span className="flex flex-col gap-1.5 pt-1">
      <StackedMeter segments={parts} />
      <span className="flex flex-wrap gap-x-3 text-caption text-ink-3">
        {parts.map(({ key, value: count }) => (
          <span key={key}>
            {t(`topic.state.${key}`)} {format.number(count)}
          </span>
        ))}
      </span>
    </span>
  )
}
