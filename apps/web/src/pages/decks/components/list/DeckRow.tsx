import { cn } from '@keiko/ui-web/lib/utils'
import type { DeckNode } from '@keiko/commands'
import { useT } from '@/shared/hooks/i18n/useT'
import { DeckCount, DeckTile, MatureShare, StudyDeckButton } from '@/features/decks'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useDeckToday } from '../../hooks/useDeckToday'
import { COLUMNS } from '../../lib/deckRows'
import { FoldButton } from './FoldButton'

export function DeckRow({
  deck,
  depth,
  selected,
  collapsed,
  minute,
  onToggle,
  onOpen,
}: {
  deck: DeckNode
  depth: number
  selected: boolean
  collapsed: boolean
  minute: number
  onToggle: () => void
  onOpen: () => void
}) {
  const t = useT()
  const today = useDeckToday(deck.id, minute)
  return (
    <ListRow
      role="button"
      tabIndex={-1}
      aria-current={selected || undefined}
      className={cn(
        'grid h-[58px] items-center gap-3 px-4',
        selected && 'bg-brand-soft/60 mark-start hover:bg-brand-soft/60',
      )}
      style={{ gridTemplateColumns: COLUMNS }}
      onClick={onOpen}
    >
      <div className="flex min-w-0 items-center gap-2" style={{ paddingInlineStart: depth * 16 }}>
        {deck.children.length > 0 ? (
          <FoldButton collapsed={collapsed} onToggle={onToggle} />
        ) : (
          depth > 0 && <span className="w-4 shrink-0" />
        )}
        {depth === 0 && <DeckTile deck={deck} size={30} />}
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" title={deck.name} className="truncate font-medium">
            {deck.name}
          </span>
          <span className="truncate text-meta text-ink-4">
            {t('home.deckMeta', { cards: deck.total, topics: deck.topics })}
          </span>
        </span>
      </div>
      <DeckCount value={today?.new} kind="new" />
      <DeckCount value={today?.learning} kind="learning" />
      <DeckCount value={today?.review} kind="due" />
      <MatureShare value={deck.matureShare} />
      <StudyDeckButton deck={deck} framed />
    </ListRow>
  )
}
