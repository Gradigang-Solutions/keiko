import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { Meter } from '@/shared/ui/figures/Meter'

export function MatureShare({ value, narrow = false }: { value: number; narrow?: boolean }) {
  const format = useFormat()
  return (
    <div className="flex items-center gap-2">
      <Meter value={value} fill="bg-green" className="flex-1" />
      <span className={cn('text-end font-mono text-caption text-ink-3', narrow ? 'w-7' : 'w-8')}>
        {format.percent(value)}
      </span>
    </div>
  )
}
