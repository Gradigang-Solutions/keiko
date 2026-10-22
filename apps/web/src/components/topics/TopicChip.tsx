import { cn } from '@keiko/ui-web/lib/utils'
import { TopicDot } from './TopicDot'

export function TopicChip({
  path,
  surface = false,
  truncate = true,
  className,
}: {
  path: string
  surface?: boolean
  truncate?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'flex items-center gap-1.5 rounded-md border border-line px-2 py-0.5',
        truncate && 'min-w-0',
        surface && 'bg-surface',
        className,
      )}
    >
      <TopicDot path={path} />
      <span dir="auto" className={cn('font-mono text-meta', truncate && 'truncate')}>
        {path}
      </span>
    </span>
  )
}
