import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { Meter } from '@/shared/ui/figures/Meter'
import { masteryTone } from '../lib/masteryTone'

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
