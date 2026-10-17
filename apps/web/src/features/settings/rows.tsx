import type { SettingKey, SettingValue } from '@keiko/commands'
import { cn } from 'cn'
import type { ReactNode } from 'react'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useSettingValue } from '@/lib/read'
import { useLongChanges } from '@/components/LongChange'

/**
 * A setting's value (its default until set) and the way to change it: through its command,
 * `settings.<key>.set`, so it's undoable and synced as the catalog says.
 */
export function useSetting<K extends SettingKey>(
  key: K,
): [SettingValue<K> | undefined, (value: SettingValue<K>) => void] {
  const t = useT()
  const long = useLongChanges()
  const value = useSettingValue(key)
  const set = (next: SettingValue<K>) => {
    // One that recalculates many cards' schedules asks first (`useLongChanges`).
    const run = long.run as (id: string, params: unknown) => Promise<boolean>
    run(`settings.${key}.set`, { value: next }).catch((error: unknown) => reportFailure(t, error))
  }
  return [value, set]
}

/** A settings page: its title (and subtitle), then its groups. */
export function SettingsPage({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  const phone = usePhone()
  return (
    <div className="flex max-w-[760px] flex-col gap-7">
      {!phone && (
        <header className="flex flex-col gap-2">
          <h1 className="font-serif text-[34px] leading-tight">{title}</h1>
          {subtitle && <p className="text-[14.5px] text-ink-3">{subtitle}</p>}
        </header>
      )}
      {phone && subtitle && <p className="px-1 text-[13px] text-ink-3">{subtitle}</p>}
      {children}
    </div>
  )
}

/** A group: its title and caption, then a card of rows. */
export function Group({
  title,
  caption,
  children,
  tone,
}: {
  title: string
  caption?: string
  children: ReactNode
  tone?: 'danger'
}) {
  const phone = usePhone()
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5 px-1 sm:px-0">
        <h2
          className={cn(
            phone
              ? 'text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase'
              : 'text-[15px] font-semibold',
            tone === 'danger' && !phone && 'text-red',
          )}
        >
          {title}
        </h2>
        {caption && <p className="text-[12.5px] text-ink-4">{caption}</p>}
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">{children}</div>
    </section>
  )
}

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
