import { topicColor } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'
import { ColorDot } from './controls/ColorDot'
import { Meter } from './figures/Meter'

export function TopicDot({ path, className }: { path: string; className?: string }) {
  return (
    <ColorDot
      color={`var(--deck-${topicColor(path)}-dot)`}
      size={2}
      shape="square"
      {...(className === undefined ? {} : { className })}
    />
  )
}

export function masteryTone(mastery: number) {
  return mastery >= 70
    ? { text: 'text-green', bar: 'bg-green' }
    : mastery >= 50
      ? { text: 'text-ink-3', bar: 'bg-ink-3' }
      : { text: 'text-amber', bar: 'bg-amber' }
}

export function MasteryBar({ mastery, className }: { mastery: number; className?: string }) {
  const format = useFormat()
  const tone = masteryTone(mastery)
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <Meter value={mastery / 100} fill={tone.bar} className="flex-1" />
      <span className={cn('font-mono text-caption', tone.text)}>
        {format.percent(mastery / 100)}
      </span>
    </span>
  )
}
