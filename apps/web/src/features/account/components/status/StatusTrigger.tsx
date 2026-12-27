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
  outline: { tone: 'warn' | 'update'; meaning: string } | null
}

const outlines = { warn: 'outline-amber', update: 'outline-brand' }

/**
 * The account menu's trigger; the menu passes its props and ref through. `rail` keeps the
 * footer's height with its text invisible, so the rows above stay put.
 */
export function StatusTrigger({
  variant,
  shown,
  ...props
}: { variant: StatusVariant; shown: StatusShown } & ComponentProps<'button'>) {
  const { name, image, line, reason, warn, busy, outline } = shown
  const meaning = outline && outline.meaning !== line ? outline.meaning : null
  const spoken = [name, line, meaning].filter(Boolean).join(' · ')
  const ring = outline && cn('rounded-full outline-2 outline-offset-2', outlines[outline.tone])
  const dot = outline?.tone !== 'warn' && <StatusDot warn={warn} busy={busy} />
  if (variant === 'avatar')
    return (
      <button
        type="button"
        aria-label={spoken}
        title={reason ?? undefined}
        className="relative rounded-full"
        {...props}
      >
        <span className={cn('flex', ring)}>
          <Avatar name={name} image={image} size="bar" />
        </span>
        {dot}
      </button>
    )
  return (
    <button
      type="button"
      aria-label={variant === 'rail' ? spoken : undefined}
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
        <span className={cn('relative flex', ring)}>
          <Avatar name={name} image={image} />
          {variant === 'rail' && dot}
        </span>
      </span>
      <StatusText variant={variant} shown={shown} meaning={meaning} />
    </button>
  )
}

function StatusDot({ warn, busy }: { warn: boolean; busy: boolean }) {
  if (!warn && !busy) return null
  return (
    <span
      className={cn(
        'absolute -end-0.5 -top-0.5 size-2 rounded-full border border-surface',
        warn ? 'bg-amber' : 'animate-pulse bg-brand',
      )}
    />
  )
}

function StatusText({
  variant,
  shown: { name, line, label, percent, warn, share },
  meaning,
}: {
  variant: StatusVariant
  shown: StatusShown
  meaning: string | null
}) {
  return (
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
      {meaning && <span className="sr-only">{meaning}</span>}
      {share !== null && (
        <Meter value={share} fill="bg-brand" height="hairline" round="full" className="mt-1" />
      )}
    </span>
  )
}
