import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const aligns = { center: 'justify-center text-center', start: 'text-start' }
const spaces = { normal: 'py-6', roomy: 'py-10' }

/** The muted line saying there is nothing to show. `inset` pads it to a panel's rows. */
export function EmptyNote({
  align = 'center',
  space = 'normal',
  inset = false,
  dashed = false,
  icon,
  className,
  children,
}: {
  align?: keyof typeof aligns
  space?: keyof typeof spaces
  inset?: boolean
  dashed?: boolean
  icon?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex items-start gap-2 text-ui text-ink-4 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0',
        aligns[align],
        spaces[space],
        (inset || dashed) && 'px-5',
        dashed && 'rounded-xl border border-dashed border-line',
        className,
      )}
    >
      {icon}
      <p>{children}</p>
    </div>
  )
}
