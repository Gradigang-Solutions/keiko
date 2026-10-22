import { cn } from '@keiko/ui-web/lib/utils'
import { Sparkle } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'

/** How a new deck starts: empty, or built with AI. */
export function StartChoice({
  value,
  onChange,
}: {
  value: 'empty' | 'ai'
  onChange: (start: 'empty' | 'ai') => void
}) {
  const t = useT()
  return (
    <div role="radiogroup" className="grid grid-cols-2 gap-2">
      {(['empty', 'ai'] as const).map((way) => (
        <button
          key={way}
          type="button"
          role="radio"
          aria-checked={value === way}
          className={cn(
            'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-start text-body',
            value === way
              ? 'border-brand bg-brand-soft text-ink-1'
              : 'border-line text-ink-2 hover:bg-pane',
          )}
          onClick={() => onChange(way)}
        >
          {way === 'ai' && <Sparkle className="size-3.5 text-brand-text" />}
          {t(way === 'empty' ? 'newDeck.startEmpty' : 'newDeck.startAi')}
        </button>
      ))}
    </div>
  )
}
