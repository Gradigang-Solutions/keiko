import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { cn } from '@keiko/ui-web/lib/utils'

/** A small select at the end of a settings row. */
export function Choice<V extends string>({
  id,
  value,
  options,
  onChange,
  mono = false,
}: {
  id?: string
  value: V | undefined
  options: readonly { value: V; label: string }[]
  onChange: (value: V) => void
  mono?: boolean
}) {
  return (
    <Select value={value ?? ''} onValueChange={(v) => onChange(v as V)}>
      <SelectTrigger id={id} size="sm" className={cn('min-w-28', mono && 'font-mono')}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
