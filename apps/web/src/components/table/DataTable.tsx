import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

/** Framed, it is its own panel; unframed, it sits in a padded panel and reaches its edges. */
export function DataTable({
  minWidth,
  framed = true,
  maxHeight,
  footer,
  className,
  children,
}: {
  minWidth?: number
  framed?: boolean
  maxHeight?: number
  footer?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        framed ? 'overflow-hidden rounded-xl border border-line bg-surface' : '-mx-5',
        className,
      )}
    >
      <div className="overflow-auto" style={maxHeight === undefined ? {} : { maxHeight }}>
        <table className="w-full text-ui" style={minWidth === undefined ? {} : { minWidth }}>
          {children}
        </table>
      </div>
      {footer}
    </div>
  )
}
