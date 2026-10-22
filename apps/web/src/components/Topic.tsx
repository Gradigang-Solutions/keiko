import { topicColor } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/format'

export function TopicDot({ path, className }: { path: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('size-2 shrink-0 rounded-xs', className)}
      style={{ background: `var(--deck-${topicColor(path)}-dot)` }}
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

export function MasteryBar({
  mastery,
  className,
  barClassName,
}: {
  mastery: number
  className?: string
  barClassName?: string
}) {
  const format = useFormat()
  const tone = masteryTone(mastery)
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <span className={cn('h-1 flex-1 overflow-hidden rounded-sm bg-line-soft', barClassName)}>
        <span className={cn('block h-full', tone.bar)} style={{ width: `${mastery}%` }} />
      </span>
      <span className={cn('font-mono text-caption', tone.text)}>
        {format.percent(mastery / 100)}
      </span>
    </span>
  )
}
