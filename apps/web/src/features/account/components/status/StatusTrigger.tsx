import { cn } from '@keiko/ui-web/lib/utils'
import type { ComponentProps } from 'react'
import { Meter } from '@/shared/ui/figures/Meter'
import { Avatar } from '../Avatar'

export type StatusVariant = 'sidebar' | 'rail' | 'avatar' | 'row'

export interface StatusShown {
  name: string
  image: string | null | undefined
  line: string
  label: string
  percent: string | null
  reason: string | null
  warn: boolean
  busy: boolean
  share: number | null
}

/**
 * The account menu's trigger; the menu passes its props and ref through. `rail` keeps the
 * footer's height with its text invisible, so the rows above stay put.
 */
export function StatusTrigger({
  variant,
  shown,
  ...props
}: { variant: StatusVariant; shown: StatusShown } & ComponentProps<'button'>) {
  const { name, image, line, label, percent, reason, warn, busy, share } = shown
  const dot = warn ? (
    <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full border border-surface bg-amber" />
  ) : (
    busy && (
      <span className="absolute -end-0.5 -top-0.5 size-2 animate-pulse rounded-full border border-surface bg-brand" />
    )
  )
  if (variant === 'avatar')
    return (
      <button
        type="button"
        aria-label={`${name} · ${line}`}
        title={reason ?? undefined}
        className="relative rounded-full"
        {...props}
      >
        <Avatar name={name} image={image} size="bar" />
        {dot}
      </button>
    )
  return (
    <button
      type="button"
      aria-label={variant === 'rail' ? `${name} · ${line}` : undefined}
      title={variant === 'rail' ? `${name} · ${reason ?? line}` : (reason ?? undefined)}
      className={
        variant === 'row'
          ? 'flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-start'
          : cn(
              'mt-2 flex items-center gap-1.5 rounded-nav border-t border-line pe-2.5 pt-2.5 pb-1 text-start hover:bg-pane',
              variant === 'rail' && 'w-full justify-center gap-0 px-0',
            )
      }
      {...props}
    >
      <span className={cn('flex shrink-0 justify-center', variant !== 'row' && 'w-9')}>
        <span className="relative flex">
          <Avatar name={name} image={image} />
          {variant === 'rail' && dot}
        </span>
      </span>
      <span
        className={cn(
          'flex min-w-0 flex-1 flex-col leading-tight',
          variant === 'rail' && 'invisible w-0 flex-none overflow-hidden',
        )}
      >
        <span dir="auto" className="truncate text-ui font-medium">
          {name}
        </span>
        <span className={cn('flex gap-1.5 text-caption', warn ? 'text-amber' : 'text-ink-4')}>
          <span className="min-w-0 truncate">{variant === 'row' ? line : label}</span>
          {variant !== 'row' && percent && (
            <span className="ms-auto shrink-0 tabular-nums">{percent}</span>
          )}
        </span>
        {share !== null && (
          <Meter value={share} fill="bg-brand" height="hairline" round="full" className="mt-1" />
        )}
      </span>
    </button>
  )
}
