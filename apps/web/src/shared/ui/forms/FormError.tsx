import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

export function FormError({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={cn('text-ui text-red', className)}>
      {children}
    </p>
  )
}
