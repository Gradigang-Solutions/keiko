import type { ReactNode } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from '@keiko/ui-web/lib/utils'

/** Radix's select values can't be empty. */
const NONE = '__none__'

export function NullableSelect({
  value,
  onChange,
  none,
  placeholder,
  id,
  label,
  size = 'default',
  mono = false,
  className,
  children,
}: {
  value: string | null
  onChange: (value: string | null) => void
  none?: ReactNode
  placeholder?: string
  id?: string
  label?: string
  size?: 'sm' | 'default'
  mono?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <Select
      value={value ?? (none ? NONE : '')}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
    >
      <SelectTrigger
        id={id}
        size={size}
        aria-label={label}
        className={cn('w-full', mono && 'font-mono text-ui', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {none && (
          <SelectItem value={NONE}>
            <span className="font-sans">{none}</span>
          </SelectItem>
        )}
        {children}
      </SelectContent>
    </Select>
  )
}
