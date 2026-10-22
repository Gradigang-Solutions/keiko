import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

export function LauncherOption({
  active,
  onHover,
  onClick,
  className,
  children,
}: {
  active: boolean
  onHover: () => void
  onClick: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <div
      role="option"
      aria-selected={active}
      data-active={active ? '' : undefined}
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2',
        active && 'bg-brand-soft',
        className,
      )}
      onMouseMove={onHover}
      onClick={onClick}
    >
      {children}
    </div>
  )
}
