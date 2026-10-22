import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { ChevronForward } from './ChevronForward'

const densities = { normal: 'py-3', compact: 'min-h-11 py-2' }

/**
 * A list row: an icon (an `IconTile`), the title over a meta line, then actions at the end.
 * With `onClick` the whole row is a button, so `end` then holds no buttons.
 */
export function ItemRow({
  icon,
  title,
  meta,
  badge,
  end,
  onClick,
  chevron = false,
  mono = false,
  density = 'normal',
}: {
  icon?: ReactNode
  title: ReactNode
  meta?: ReactNode
  badge?: ReactNode
  end?: ReactNode
  onClick?: () => void
  chevron?: boolean
  mono?: boolean
  density?: keyof typeof densities
}) {
  const className = cn(
    'flex w-full items-center gap-3 border-b border-line-soft px-4 text-start last:border-b-0 sm:px-5',
    densities[density],
    onClick && 'transition-colors hover:bg-pane',
  )
  const content = (
    <>
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span
            dir="auto"
            className={cn('truncate', mono ? 'font-mono text-ui' : 'text-body font-medium')}
          >
            {title}
          </span>
          {badge}
        </span>
        {meta && <span className="text-ui text-ink-3">{meta}</span>}
      </span>
      {end}
      {chevron && <ChevronForward />}
    </>
  )
  return onClick ? (
    <button type="button" className={className} onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  )
}
