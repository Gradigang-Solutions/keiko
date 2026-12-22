import { cn } from '@keiko/ui-web/lib/utils'

export function StackedMeter({
  segments,
  grow = false,
  className,
}: {
  segments: readonly { key: string; value: number; className: string }[]
  grow?: boolean
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex h-1.5 gap-0.5 overflow-hidden rounded-sm bg-line-soft',
        grow && 'meter-grow',
        className,
      )}
    >
      {segments.map((segment) =>
        segment.value > 0 ? (
          <span
            key={segment.key}
            className={segment.className}
            style={{ flexGrow: segment.value, flexBasis: 0 }}
          />
        ) : null,
      )}
    </span>
  )
}
