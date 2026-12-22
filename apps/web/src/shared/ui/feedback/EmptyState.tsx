import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { CardFan } from '../page/CardFan'

const looks = {
  hero: {
    box: 'gap-4 py-14',
    fan: 'lg',
    title: 'font-serif text-figure',
  },
  plain: {
    box: 'gap-3 py-12',
    fan: 'md',
    title: 'text-lead font-semibold',
  },
} as const

export function EmptyState({
  title,
  body,
  actions,
  look = 'plain',
}: {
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
      <CardFan size={looks[look].fan} />
      <h2 className={looks[look].title}>{title}</h2>
      {body && <p className="max-w-[520px] text-body text-ink-3">{body}</p>}
      {actions && <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  )
}
