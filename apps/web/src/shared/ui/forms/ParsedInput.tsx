import { Input } from '@keiko/ui-web/components/input'
import { composing } from '@/shared/lib/composing'
import { sameJson } from '@keiko/core'
import { useState } from 'react'

export function ParsedInput({
  value,
  parse,
  onCommit,
  className,
  suffix,
  placeholder,
  live = false,
}: {
  value: string
  parse: (text: string) => unknown
  onCommit: (value: unknown) => void
  className?: string
  suffix?: string
  placeholder?: string
  live?: boolean
}) {
  const [text, setText] = useState(value)
  const [shownValue, setShownValue] = useState(value)
  if (shownValue !== value) {
    setShownValue(value)
    if (!live || !sameJson(parse(value), parse(text))) setText(value)
  }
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
        className={className ?? 'h-8 w-20 text-end font-mono text-ui'}
        onChange={(event) => {
          setText(event.target.value)
          const typed = live ? parse(event.target.value) : null
          if (typed !== null) onCommit(typed)
        }}
        onBlur={() => {
          commit()
          if (live) setText(value)
        }}
        onKeyDown={(event) => {
          if (composing(event)) return
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape') setText(value)
        }}
      />
      {suffix && <span className="text-meta text-ink-4">{suffix}</span>}
    </span>
  )
}
