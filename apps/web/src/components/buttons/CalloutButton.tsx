import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { IconTile } from '@/components/controls/IconTile'
import { ChevronForward } from '@/components/rows/ChevronForward'

/** A brand-tinted row that starts something: icon tile, title over a hint, chevron. */
export function CalloutButton({
  icon,
  title,
  hint,
  dense = false,
  onClick,
}: {
  icon: ReactNode
  title: string
  hint?: ReactNode
  dense?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={cn(
        'flex w-full items-center rounded-xl border border-brand/30 bg-brand-soft px-4 text-start hover:border-brand/50',
        dense ? 'gap-2.5 py-3' : 'gap-3.5 py-3.5',
      )}
      onClick={onClick}
    >
      {dense ? (
        <span className="flex shrink-0 text-brand-text [&_svg]:size-4">{icon}</span>
      ) : (
        <IconTile icon={icon} size="lg" tone="brand" className="[&_svg]:size-4" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('text-lead text-ink-1', !dense && 'font-semibold')}>{title}</span>
        {hint && <span className="text-ui text-ink-3">{hint}</span>}
      </span>
      <ChevronForward className="text-brand-text" />
    </button>
  )
}
