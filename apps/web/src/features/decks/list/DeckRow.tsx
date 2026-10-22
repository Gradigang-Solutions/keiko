import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { DeckNode } from '@keiko/commands'
import { useT } from '@/lib/i18n/useT'
import { DeckTile } from '@/components/decks/DeckTile'
import { IconButton } from '@/components/buttons/IconButton'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { ListRow } from '@/components/rows/ListRow'
import { DeckCount } from '../cells/DeckCount'
import { MatureShare } from '../cells/MatureShare'
import { StudyDeckButton } from '../cells/StudyDeckButton'
import { useDeckToday } from '../useDeckToday'
import { COLUMNS, PHONE_COLUMNS } from './deckRows'

/** One deck in the Decks screen's tree, with today's counts. */
export function DeckRow({
  deck,
  depth,
  selected,
  collapsed,
  phone,
  minute,
  onToggle,
  onOpen,
}: {
  deck: DeckNode
  depth: number
  selected: boolean
  collapsed: boolean
  phone: boolean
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
      style={{ gridTemplateColumns: phone ? PHONE_COLUMNS : COLUMNS }}
      onClick={onOpen}
    >
      <div className="flex min-w-0 items-center gap-2" style={{ paddingInlineStart: depth * 28 }}>
        {deck.children.length > 0 ? (
          <IconButton
            label={t(collapsed ? 'decks.expand' : 'decks.collapse')}
            aria-expanded={!collapsed}
            size="sm"
            inkOnHover
            className="-mx-1.5"
            onClick={(event) => {
              event.stopPropagation()
              onToggle()
            }}
          >
            {collapsed ? (
              <ChevronRight className="size-3.5 rtl:-scale-x-100" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </IconButton>
        ) : (
          depth > 0 && <span className="w-4" />
        )}
        <DeckTile deck={deck} size={depth > 0 ? 24 : 30} />
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" className="truncate font-medium">
            {deck.name}
          </span>
          <span className="truncate text-meta text-ink-4">
            {phone
              ? t('home.cards', { count: deck.total })
              : t('home.deckMeta', { cards: deck.total, topics: deck.topics })}
          </span>
        </span>
      </div>
      <DeckCount value={today?.new} kind="new" />
      <DeckCount value={today?.learning} kind="learning" />
      <DeckCount value={today?.review} kind="due" />
      {phone ? (
        <ChevronForward />
      ) : (
        <>
          <MatureShare value={deck.matureShare} />
          <StudyDeckButton deck={deck} framed />
        </>
      )}
    </ListRow>
  )
}
