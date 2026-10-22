import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

const sizes = {
  sm: { box: '', title: 'text-body font-medium', body: 'text-ui text-ink-4' },
  md: { box: 'gap-1', title: 'text-lead font-semibold', body: 'text-body text-ink-3' },
}

export function OptionText({
  title,
  body,
  size = 'sm',
  className,
  children,
}: {
  title: ReactNode
  body: ReactNode
  size?: keyof typeof sizes
  className?: string
  children?: ReactNode
}) {
  const style = sizes[size]
  return (
    <span className={cn('flex min-w-0 flex-col', style.box, className)}>
      <span className={style.title}>{title}</span>
      <span className={style.body}>{body}</span>
      {children}
    </span>
  )
}
