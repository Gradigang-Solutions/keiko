import { cn } from '@keiko/ui-web/lib/utils'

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
