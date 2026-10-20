import type { SettingKey, SettingValue } from '@keiko/commands'
import { cn } from 'cn'
import { createContext, useContext, type ReactNode } from 'react'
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

/** A settings page: its title (and subtitle), then its groups; `wide` for a table (the AI log). */
/**
 * The section list Settings shows beside a section's page (none on a phone or a full-width page):
 * the page puts it beside its content, under its title.
 */
export const SettingsMenu = createContext<ReactNode>(null)

export function SettingsPage({
  title,
  subtitle,
  wide = false,
  children,
}: {
  title: string
  subtitle?: string
  wide?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  const menu = useContext(SettingsMenu)
  const header = (
    <header className="flex flex-col gap-2">
      <h1 className="font-serif text-[34px] leading-tight">{title}</h1>
      {subtitle && <p className="text-[14.5px] text-ink-3">{subtitle}</p>}
    </header>
  )
  // With the section list, the title over the content and the list beside the content: it starts
  // level with the first group and stays in view as the page scrolls.
  if (menu && !phone)
    return (
      <div className="flex flex-col gap-7">
        <div className={cn('ps-[232px]', !wide && 'max-w-[992px]')}>{header}</div>
        <div className="flex items-start gap-8">
          <div className="sticky top-7 w-[200px] shrink-0">{menu}</div>
          <div className={cn('flex min-w-0 flex-1 flex-col gap-7', !wide && 'max-w-[760px]')}>
            {children}
          </div>
        </div>
      </div>
    )
  return (
    <div className={cn('flex flex-col gap-7', !wide && 'max-w-[760px]')}>
      {!phone && header}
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
  return (
    <section className="flex flex-col gap-2.5">
      <GroupHeading title={title} {...(caption ? { caption } : {})} {...(tone ? { tone } : {})} />
      <GroupBox>{children}</GroupBox>
    </section>
  )
}

/** A group's title and caption, for a group whose box sits apart from them (a note type's cards). */
export function GroupHeading({
  title,
  caption,
  tone,
}: {
  title: string
  caption?: string
  tone?: 'danger'
}) {
  const phone = usePhone()
  return (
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
  )
}

/** A group's box: its rows on the surface. */
export function GroupBox({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-xl border border-line bg-surface">{children}</div>
}
