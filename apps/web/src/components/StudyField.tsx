import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useState } from 'react'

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

interface Check {
  safeParse(value: unknown): { success: boolean; data?: unknown }
}

export const numberOf =
  (schema: Check, scale = 1) =>
  (text: string) => {
    if (!text.trim()) return null
    const typed = Number(text.replace(',', '.'))
    if (!Number.isFinite(typed)) return null
    // 90 × 0.01 is 0.9, not 0.9000000000000001.
    const value = scale === 1 ? typed : Number((typed * scale).toPrecision(12))
    const checked = schema.safeParse(value)
    return checked.success && checked.data !== null ? checked.data : null
  }

export const listOf =
  (schema: Check, item: (part: string) => unknown = (part) => part) =>
  (text: string) => {
    const parts = text
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
    if (parts.length === 0) return null
    const checked = schema.safeParse(parts.map(item))
    return checked.success && checked.data !== null ? checked.data : null
  }
