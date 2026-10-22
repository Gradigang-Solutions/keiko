import { cn } from '@keiko/ui-web/lib/utils'
import type { HTMLAttributes } from 'react'

export function ListRow({
  as: Tag = 'div',
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { as?: 'li' | 'tr' | 'div' | 'section' }) {
  return (
    <Tag
      className={cn(
        'border-b border-line-soft last:border-b-0',
        props.onClick && 'cursor-pointer transition-colors hover:bg-pane',
        className,
      )}
      {...props}
    />
  )
}
