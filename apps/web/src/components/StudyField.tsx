import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useState } from 'react'

/**
 * A text box that commits on Enter or leaving it, when what's typed parses; what doesn't stays,
 * marked invalid, until it's corrected or Escape puts the value back.
 */
export function Field({
  value,
  parse,
  onCommit,
  className,
  suffix,
  placeholder,
}: {
  value: string
  parse: (text: string) => unknown
  onCommit: (value: unknown) => void
  className?: string
  suffix?: string
  placeholder?: string
}) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const parsed = parse(text)
  const commit = () => {
    if (text !== value && parsed !== null) onCommit(parsed)
  }
  return (
    <span className="flex items-center gap-1">
      <Input
        value={text}
        // What's shown unchanged is never wrong (no FSRS parameters: the defaults).
        aria-invalid={text !== value && parsed === null}
        placeholder={placeholder}
        className={className ?? 'h-8 w-20 text-end font-mono text-[12.5px]'}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape') setText(value)
        }}
      />
      {suffix && <span className="text-[12px] text-ink-4">{suffix}</span>}
    </span>
  )
}

export const number =
  (min: number, max: number, integer = true) =>
  (text: string) => {
    const value = Number(text.replace(',', '.'))
    if (!Number.isFinite(value) || value < min || value > max) return null
    if (integer && !Number.isInteger(value)) return null
    return value
  }
