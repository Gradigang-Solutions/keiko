import { STRUGGLING_LAPSES } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { questionOf } from '@/shared/lib/questionOf'
import { useCardStatus } from '@/shared/hooks/useCardStatus'
import { useBrowse } from '../hooks/state/useBrowse'
import { useVirtualRows } from '../hooks/useVirtualRows'

const PHONE_ROW = 76

export function CardList() {
  const t = useT()
  const format = useFormat()
  const status = useCardStatus()
  const { cards, selected, selecting, toggle, setActive, setEditing, loadMore } = useBrowse()
  const { scroller, rows, items } = useVirtualRows({
    count: cards.length,
    height: PHONE_ROW,
    overscan: 8,
    ahead: 10,
    onEnd: loadMore,
  })
  const choosing = selecting || selected.size > 0
  const bottom = selected.size > 0 ? 'pb-24' : 'pb-4'
  return (
    <div ref={scroller} className={cn('-mx-4 min-h-0 flex-1 overflow-y-auto', bottom)}>
      <div className="relative" style={{ height: rows.getTotalSize() }}>
        {items.map((item) => {
          const card = cards[item.index]!
          const { text, tone } = status(card)
          const isSelected = selected.has(card.id)
          return (
            <button
              key={card.id}
              type="button"
              className="absolute inset-x-0 flex items-center gap-3 border-b border-line-soft px-4 text-start"
              style={{ top: item.start, height: PHONE_ROW }}
              onClick={() => {
                if (choosing) return toggle(card)
                setActive(card.id)
                setEditing(card.id)
              }}
            >
              {choosing && (
                <span
                  aria-hidden
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border',
                    isSelected ? 'border-brand bg-brand text-on-brand' : 'border-line',
                  )}
                >
                  {isSelected && '✓'}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span dir="auto" className="truncate font-serif text-reading text-ink-1">
                  {questionOf(card)}
                </span>
                <span className="flex items-center gap-1.5 text-meta text-ink-4">
                  {card.tags[0] && (
                    <span dir="auto" className="truncate font-mono">
                      {card.tags[0].split('::').at(-1)}
                    </span>
                  )}
                  {card.tags[0] && <span>·</span>}
                  <span className={tone}>{text}</span>
                  {card.dueInDays !== null && card.state !== 'new' && (
                    <span>· {format.inDays(card.dueInDays)}</span>
                  )}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 text-meta',
                  card.lapses >= STRUGGLING_LAPSES ? 'text-amber' : 'text-ink-4',
                )}
              >
                {t('browse.lapses', { count: card.lapses })}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
