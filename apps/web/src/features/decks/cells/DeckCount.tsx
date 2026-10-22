import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'

const tones = {
  new: 'text-brand-text',
  learning: 'text-amber',
  due: 'font-medium text-ink-1',
}

/** One of a deck's new, learning and due counts, dimmed at zero and blank while it loads. */
export function DeckCount({
  value,
  kind,
  className,
}: {
  value: number | undefined
  kind: keyof typeof tones
  className?: string
}) {
  const format = useFormat()
  return (
    <span
      className={cn('text-end font-mono text-ui', value ? tones[kind] : 'text-ink-4/60', className)}
    >
      {value === undefined ? '' : format.number(value)}
    </span>
  )
}
