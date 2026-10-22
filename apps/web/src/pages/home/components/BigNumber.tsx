import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const sizes = {
  jumbo: 'text-jumbo tracking-[-0.035em]',
  page: 'text-page-title tracking-[-0.03em]',
  figure: 'text-figure tracking-[-0.02em]',
}

export function BigNumber({
  value,
  unit,
  size,
  className,
}: {
  value: ReactNode
  unit?: ReactNode
  size: keyof typeof sizes
  className?: string
}) {
  return (
    <div className={cn('flex items-baseline gap-2', className)}>
      <div className={cn('leading-none font-medium', sizes[size])}>{value}</div>
      {unit && <div className="text-ui text-ink-4">{unit}</div>}
    </div>
  )
}
