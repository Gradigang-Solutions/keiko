import type { ReactNode } from 'react'
import { RadioGroupItem } from '@keiko/ui-web/components/radio-group'
import { cn } from '@keiko/ui-web/lib/utils'

export function RadioOption({
  value,
  className,
  children,
}: {
  value: string
  className?: string
  children: ReactNode
}) {
  return (
    <label className={cn('flex cursor-pointer items-center gap-2.5 text-body', className)}>
      <RadioGroupItem value={value} />
      {children}
    </label>
  )
}
