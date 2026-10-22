import { cn } from '@keiko/ui-web/lib/utils'
import type { CSSProperties, ReactNode, Ref } from 'react'

export function TooltipBox({
  children,
  className,
  style,
  ref,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLDivElement>
}) {
  return (
    <div
      ref={ref}
      className={cn(
        'pointer-events-none rounded-md border border-line bg-surface px-2.5 py-1.5 text-meta whitespace-nowrap text-ink-1 shadow-sm',
        className,
      )}
      style={style}
    >
      {children}
    </div>
  )
}
