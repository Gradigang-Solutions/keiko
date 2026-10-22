import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

const looks = {
  hero: {
    box: 'gap-4 py-14',
    icon: 'size-16 rounded-xl border border-line bg-surface text-brand-text shadow-sm [&_svg]:size-7',
    title: 'font-serif text-figure',
  },
  plain: {
    box: 'gap-3 py-12',
    icon: 'size-10 rounded-xl bg-brand-soft text-brand-text [&_svg]:size-4',
    title: 'text-lead font-semibold',
  },
}

/** The large framed panel that stands in for a list with nothing in it. */
export function EmptyState({
  icon,
  title,
  body,
  actions,
  look = 'plain',
}: {
  icon?: ReactNode
  title: string
  body?: ReactNode
  actions?: ReactNode
  look?: keyof typeof looks
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-xl border border-line bg-surface px-6 text-center',
        looks[look].box,
      )}
    >
      {icon && (
        <span className={cn('flex items-center justify-center', looks[look].icon)}>{icon}</span>
      )}
      <h2 className={looks[look].title}>{title}</h2>
      {body && <p className="max-w-[520px] text-body text-ink-3">{body}</p>}
      {actions && <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  )
}
