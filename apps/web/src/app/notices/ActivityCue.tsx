import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/i18n/useT'
import { useLongChanges } from '@/components/dialogs/longChange/useLongChanges'
import { useSlowActivity } from './useSlowActivity'

export function ActivityCue() {
  const t = useT()
  const { showing } = useLongChanges()
  const slow = useSlowActivity()
  if (slow.size === 0 || showing) return null
  const progress = [...slow.values()].findLast((p) => p?.total)
  const share = progress?.total ? Math.min(progress.done / progress.total, 1) : null
  return (
    <div
      role="progressbar"
      aria-label={t('activity.working')}
      aria-valuemin={0}
      aria-valuemax={100}
      {...(share === null ? {} : { 'aria-valuenow': Math.round(share * 100) })}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-line-soft"
    >
      <div
        className={cn(
          'h-full bg-brand transition-[width] duration-200',
          share === null && 'w-full animate-pulse motion-reduce:animate-none',
        )}
        style={share === null ? undefined : { width: `${share * 100}%` }}
      />
    </div>
  )
}
