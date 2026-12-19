import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'

const GB = 1_000_000_000

const shown = (bytes: number | null) =>
  bytes === null ? '' : String(Math.round((bytes / GB) * 100) / 100)

export function SizeInput({
  bytes,
  label,
  placeholder,
  onCommit,
}: {
  bytes: number | null
  label: string
  placeholder: string
  onCommit: (bytes: number | null) => void
}) {
  const [draft, setDraft] = useState(() => shown(bytes))
  const commit = () => {
    const text = draft.trim()
    const value = text === '' ? null : Number.parseFloat(text.replace(',', '.'))
    if (value !== null && !(value >= 0)) return setDraft(shown(bytes))
    const next = value === null ? null : Math.round(value * GB)
    if (next !== bytes) onCommit(next)
  }
  return (
    <span className="flex items-center gap-2">
      <Input
        inputMode="decimal"
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        className="w-24 text-end font-mono"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && commit()}
      />
      <span className="text-ui text-ink-3">GB</span>
    </span>
  )
}
