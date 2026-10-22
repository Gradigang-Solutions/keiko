import { cn } from '@keiko/ui-web/lib/utils'
import { Pin } from 'lucide-react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

export function PinToggle({
  topic,
  reveal = false,
  className,
}: {
  topic: { id: string; pinned: boolean }
  reveal?: boolean
  className?: string
}) {
  const t = useT()
  const run = useRun()
  const label = topic.pinned ? t('topic.unpin') : t('topic.pin')
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={topic.pinned}
      title={label}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded transition-opacity [&_svg]:size-3',
        topic.pinned ? 'text-ink-2 hover:text-ink-1' : 'text-faint hover:text-ink-3',
        !topic.pinned &&
          reveal &&
          'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden',
        className,
      )}
      onClick={() => run(topic.pinned ? 'topic.unpin' : 'topic.pin', { topicId: topic.id })}
    >
      <Pin className={cn(topic.pinned && 'fill-current')} />
    </button>
  )
}
