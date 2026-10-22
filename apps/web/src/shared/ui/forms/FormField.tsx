import type { ReactNode } from 'react'
import { cn } from '@keiko/ui-web/lib/utils'

const gaps = { '1.5': 'gap-1.5', '2': 'gap-2' }

export function FormField({
  label,
  htmlFor,
  hint,
  gap = '1.5',
  className,
  children,
}: {
  label: ReactNode
  htmlFor?: string
  hint?: ReactNode
  gap?: keyof typeof gaps
  className?: string
  children: ReactNode
}) {
  const Label = htmlFor ? 'label' : 'span'
  return (
    <div className={cn('flex flex-col', gaps[gap], className)}>
      <Label
        htmlFor={htmlFor}
        className="text-caption font-medium tracking-caps text-ink-4 uppercase"
      >
        {label}
        {hint && <span className="ms-1.5 normal-case">· {hint}</span>}
      </Label>
      {children}
    </div>
  )
}
