import { cn } from 'cn'
import type { ReactNode } from 'react'

/*
 * A settings row and its segmented control: Settings' pages, and the forms that offer the same
 * choices elsewhere (the Export dialog).
 */

/** A row: label and description at the start, its control at the end (under them when narrow). */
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
  /** The control goes under the label (a preview, a list). */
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
        <label htmlFor={htmlFor} className="text-[14px] font-medium text-ink-1">
          {label}
        </label>
        {description && <span className="text-[12.5px] text-ink-3">{description}</span>}
      </div>
      {children && (
        <div className={cn('flex items-center gap-2', !stacked && 'ms-auto')}>{children}</div>
      )}
    </div>
  )
}

/** A segmented control: one of a few values. */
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
  /** Across the whole width, the options sharing it (a phone's Edit / Preview). */
  fill?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex rounded-lg bg-pane p-0.5', fill && 'w-full p-[3px]')}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className={cn(
            'h-7 rounded-md px-3 text-[13px] text-ink-3',
            fill && 'h-9 flex-1 text-[14px]',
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
