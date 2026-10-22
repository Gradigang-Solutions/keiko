import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

export function SettingRow({
  label,
  description,
  children,
  htmlFor,
  stacked = false,
}: {
  label: ReactNode
  description?: ReactNode
  children?: ReactNode
  htmlFor?: string
  stacked?: boolean
}) {
  return (
    <div
      className={cn(
        'flex gap-x-4 gap-y-3 border-b border-line-soft px-4 py-3.5 last:border-b-0 sm:gap-x-6 sm:px-5',
        stacked ? 'flex-col' : 'flex-wrap items-center',
      )}
    >
      <div
        className={cn(
          'flex min-w-0 flex-col gap-0.5',
          !stacked && 'flex-[1_1_112px] sm:flex-[1_1_240px]',
        )}
      >
        <label htmlFor={htmlFor} className="text-body font-medium text-ink-1">
          {label}
        </label>
        {description && <span className="text-ui text-ink-3">{description}</span>}
      </div>
      {children && (
        <div className={cn('flex items-center gap-2', !stacked && 'ms-auto')}>{children}</div>
      )}
    </div>
  )
}
