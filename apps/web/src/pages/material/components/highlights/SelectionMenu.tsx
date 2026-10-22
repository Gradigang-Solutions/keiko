import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from '@keiko/ui-web/lib/utils'
import { Plus, Sparkle } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

export function SelectionMenu({
  x,
  y,
  onHighlight,
  onMakeCard,
  onExplain,
}: {
  x: number
  y: number
  onHighlight: () => void
  onMakeCard: () => void
  onExplain?: () => void
}) {
  const t = useT()
  const phone = usePhone()
  return (
    <div
      role="toolbar"
      aria-label={t('doc.selection')}
      className={cn(
        'absolute z-10 flex -translate-x-1/2 -translate-y-full gap-0.5 rounded-lg p-1 shadow-lg',
        phone ? 'bg-ink-1 text-paper' : 'border border-line bg-surface',
      )}
      style={{ left: x, top: y - 8 }}
      // Keeps the selection while a button is pressed.
      onPointerDown={(event) => event.preventDefault()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-ui',
          phone ? 'hover:bg-white/10' : 'hover:bg-pane',
        )}
        onClick={onHighlight}
      >
        <span className="size-2.5 rounded-swatch bg-[rgb(250_210_80)]" />
        {t('doc.highlight')}
        {!phone && <Kbd>H</Kbd>}
      </button>
      <button
        type="button"
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-ui',
          phone ? 'hover:bg-white/10' : 'hover:bg-pane',
        )}
        onClick={onMakeCard}
      >
        <Plus className="size-3.5" />
        {t('doc.makeCard')}
      </button>
      {onExplain && (
        <button
          type="button"
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-ui',
            phone ? 'hover:bg-white/10' : 'hover:bg-pane',
          )}
          onClick={onExplain}
        >
          <Sparkle className={cn('size-3.5', !phone && 'text-brand-text')} />
          {t('doc.explain')}
        </button>
      )}
    </div>
  )
}
