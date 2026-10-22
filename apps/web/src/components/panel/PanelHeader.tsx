import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const looks = {
  title: { bar: 'px-5 py-4', title: 'text-lead font-semibold tracking-heading' },
  label: {
    bar: 'px-4 py-3',
    title: 'text-caption font-medium tracking-caps text-ink-4 uppercase',
  },
}

/** The bordered strip on top of a list panel, its controls at the end. */
export function PanelHeader({
  title,
  count,
  look = 'title',
  children,
}: {
  title: string
  count?: ReactNode
  look?: keyof typeof looks
  children?: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2.5 border-b border-line-soft',
        looks[look].bar,
      )}
    >
      <h2 className={looks[look].title}>{title}</h2>
      {count !== undefined && <span className="text-ui text-ink-4">{count}</span>}
      {children && <div className="ms-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}
