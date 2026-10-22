import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** A tappable line in the deck's lists of topics and note types. */
export function DetailRow({
  disabled,
  onClick,
  className,
  children,
}: {
  disabled: boolean
  onClick: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={cn(
        'flex items-center gap-3 rounded-md px-1 py-1 text-start hover:bg-pane',
        className,
      )}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
