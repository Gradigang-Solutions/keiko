import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

export function NumberCell({
  edge = false,
  nowrap = false,
  warn = false,
  className,
  children,
}: {
  edge?: boolean
  nowrap?: boolean
  warn?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <td
      className={cn(
        'py-2.5 text-end font-mono text-meta',
        edge ? 'px-5' : 'px-3',
        nowrap && 'whitespace-nowrap',
        className,
        warn && 'text-amber',
      )}
    >
      {children}
    </td>
  )
}
