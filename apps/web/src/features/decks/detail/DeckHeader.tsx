import type { DeckColor } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { DeckTile } from '@/components/decks/DeckTile'
import { useDeckNode } from '../deckTree'
import { DeckMenu } from '../menu/DeckMenu'

/** The deck's tile, name, when it was made and how many subdecks it has, and its menu. */
export function DeckHeader({
  deck,
  phone,
}: {
  deck: { id: string; name: string; color: DeckColor; parentId: string | null; createdAt: number }
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const subdecks = useDeckNode(deck.id)?.children.length ?? 0
  return (
    <div
      className={cn(
        'flex gap-3',
        phone ? 'relative flex-col items-center text-center' : 'items-center',
      )}
    >
      <DeckTile deck={deck} size={phone ? 56 : 40} />
      <div className="flex min-w-0 flex-1 flex-col">
        <h1
          dir="auto"
          className={cn('font-semibold', phone ? 'text-title' : 'truncate text-reading')}
        >
          {deck.name}
        </h1>
        <p className="text-ui text-ink-4">
          {t('decks.meta', {
            created: format.date(deck.createdAt, { month: 'long', year: 'numeric' }),
            subdecks,
          })}
        </p>
      </div>
      {phone ? (
        <div className="absolute end-0 top-0">
          <DeckMenu deck={deck} />
        </div>
      ) : (
        <DeckMenu deck={deck} />
      )}
    </div>
  )
}
