import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const sizes = {
  title: 'text-title',
  figure: 'text-figure',
  // type-ok: follows the strip's width (Stats).
  fluid: 'text-[clamp(17px,2.9cqi,26px)]',
}

const tones = {
  normal: 'text-ink-1',
  good: 'text-green',
  warn: 'text-amber',
  brand: 'text-brand-text',
}

const looks = {
  strip: 'flex min-w-0 flex-col gap-1',
  boxed: 'flex min-w-0 flex-col gap-1.5 rounded-xl border border-line bg-surface p-4',
  cell: 'flex min-w-0 flex-col items-center gap-0.5',
}

/** `cell` puts the figure over a small label; `strip` and `boxed` put the label first. */
export function Metric({
  label,
  value,
  detail,
  tone = 'normal',
  size = 'figure',
  look = 'strip',
  className,
}: {
  label: ReactNode
  value: ReactNode
  detail?: ReactNode
  tone?: keyof typeof tones
  size?: keyof typeof sizes
  look?: keyof typeof looks
  className?: string
}) {
  const figure = (
    <span
      className={cn(
        'leading-tight font-semibold tracking-heading tabular-nums',
        sizes[size],
        tones[tone],
      )}
    >
      {value}
    </span>
  )
  return (
    <div className={cn(looks[look], className)}>
      {look === 'cell' ? (
        <>
          {figure}
          <span className="text-caption text-ink-4">{label}</span>
        </>
      ) : (
        <>
          <span className="truncate text-ui text-ink-3">{label}</span>
          {figure}
        </>
      )}
      {detail && <span className="text-meta text-ink-4">{detail}</span>}
    </div>
  )
}
