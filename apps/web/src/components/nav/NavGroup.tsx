import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** On the rail, a group's label becomes a hairline; `end` pushes the group to the bottom. */
export function NavGroup({
  rail,
  label,
  end = false,
  children,
}: {
  rail: boolean
  label?: string
  end?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn('flex flex-col gap-px', rail && 'items-center', end && 'mt-auto')}>
      {label &&
        (rail ? (
          <div aria-hidden className="flex w-6 items-center pb-1.5 text-caption">
            <span className="invisible">·</span>
            <span className="h-px flex-1 bg-line" />
          </div>
        ) : (
          <div className="px-2.5 pb-1.5 text-caption font-medium tracking-column text-ink-4">
            {label}
          </div>
        ))}
      {children}
    </div>
  )
}
