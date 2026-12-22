import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'
import { usePhone } from '@/shared/hooks/usePhone'

const tones = { plain: 'border-line bg-surface', brand: 'border-brand/30 bg-brand-soft' }

export function Banner({
  tone = 'plain',
  title,
  detail,
  detailTruncate = false,
  children,
}: {
  tone?: keyof typeof tones
  title: string
  detail: ReactNode
  detailTruncate?: boolean
  children: ReactNode
}) {
  const phone = usePhone()
  return (
    <section
      className={cn('flex flex-wrap items-center gap-4 rounded-xl border px-6 py-4', tones[tone])}
    >
      <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-0.5">
        <span className="text-body font-semibold">{title}</span>
        <span dir="auto" className={cn('text-ui text-ink-3', detailTruncate && 'truncate')}>
          {detail}
        </span>
      </div>
      <div className={cn('flex flex-wrap gap-2', phone && 'w-full *:flex-1')}>{children}</div>
    </section>
  )
}
