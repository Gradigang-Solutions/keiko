import type { DeckNode } from '@keiko/commands'
import { useT } from '@/shared/hooks/i18n/useT'
import { DeckCount, DeckTile } from '@/features/decks'
import { ChevronForward } from '@/shared/ui/rows/ChevronForward'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useDeckToday } from '../../hooks/useDeckToday'
import { FoldButton } from './FoldButton'

const DEEPEST_INDENT = 4

export function PhoneDeckRow({
  deck,
  depth,
  collapsed,
  minute,
  onToggle,
  onOpen,
}: {
  deck: DeckNode
  depth: number
  collapsed: boolean
  minute: number
  onToggle: () => void
  onOpen: () => void
}) {
  return (
    <ListRow
      role="button"
      tabIndex={-1}
      className="flex min-h-[58px] items-stretch ps-1 pe-3"
      onClick={onOpen}
    >
      {Array.from({ length: Math.min(depth, DEEPEST_INDENT) }, (_, level) => (
        <span key={level} className="w-3 shrink-0 border-s border-line-soft" />
      ))}
      <span className="flex w-9 shrink-0 items-center justify-center">
        {deck.children.length > 0 && <FoldButton collapsed={collapsed} onToggle={onToggle} />}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2.5 py-2">
        {depth === 0 && <DeckTile deck={deck} size={30} />}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span dir="auto" className="line-clamp-2 leading-[1.3] font-medium">
            {deck.name}
          </span>
          <TodayCounts deckId={deck.id} minute={minute} />
        </span>
        <ChevronForward />
      </span>
    </ListRow>
  )
}

function TodayCounts({ deckId, minute }: { deckId: string; minute: number }) {
  const t = useT()
  const today = useDeckToday(deckId, minute)
  const counts = [
    ['new', today?.new, t('decks.new')],
    ['learning', today?.learning, t('decks.learning')],
    ['due', today?.review, t('decks.due')],
  ] as const
  return (
    <span className="flex min-h-4.5 flex-wrap gap-x-2.5 text-meta text-ink-4">
      {today?.total === 0
        ? t('decks.nothingToday')
        : counts.map(
            ([kind, value, label]) =>
              !!value && (
                <span key={kind}>
                  <DeckCount value={value} kind={kind} className="text-meta" /> {label}
                </span>
              ),
          )}
    </span>
  )
}
