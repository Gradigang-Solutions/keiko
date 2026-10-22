import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

export function Row({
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

export function Segmented<V extends string>({
  value,
  options,
  onChange,
  label,
  fill = false,
}: {
  value: V | undefined
  options: readonly { value: V; label: string }[]
  onChange: (value: V) => void
  label: string
  fill?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex rounded-lg bg-pane p-0.5', fill && 'w-full p-0.75')}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={cn(
            'h-7 rounded-md px-3 text-ui text-ink-3',
            fill && 'h-9 flex-1 text-body',
            value === option.value && 'bg-surface font-medium text-ink-1 shadow-xs',
          )}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
