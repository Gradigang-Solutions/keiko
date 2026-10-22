import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** A note in a box on the pane colour, with an action at its end. */
export function Notice({
  icon,
  action,
  className,
  children,
}: {
  icon?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-lg border border-line bg-pane px-3 py-2.5 text-ui text-ink-2 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-ink-4',
        className,
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  )
}
