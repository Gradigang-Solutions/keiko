import { cn } from '@keiko/ui-web/lib/utils'
import type { ReactNode } from 'react'

export function CardPaper({ phone, children }: { phone: boolean; children: ReactNode }) {
  return (
    <article
      className={cn(
        'mx-auto flex w-full max-w-review flex-col border border-line bg-review-card shadow-review-card',
        phone
          ? 'min-h-[500px] rounded-3xl px-6 pt-6 pb-6'
          : 'min-h-[560px] rounded-2xl px-10 pt-7 pb-8',
      )}
    >
      {children}
    </article>
  )
}
