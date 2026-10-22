import { useT } from '@/lib/i18n/useT'
import { ColumnHead } from '@/components/table/ColumnHead'
import { DeckRow } from './DeckRow'
import { COLUMNS, type DeckRowItem, PHONE_COLUMNS } from './deckRows'

/** The Decks screen's column head and rows. */
export function DeckTable({
  rows,
  selected,
  collapsed,
  phone,
  minute,
  onToggle,
  onOpen,
}: {
  rows: DeckRowItem[]
  selected: string | null
  collapsed: ReadonlySet<string>
  phone: boolean
  minute: number
  onToggle: (id: string) => void
  onOpen: (id: string) => void
}) {
  const t = useT()
  return (
    <div className={phone ? '' : 'overflow-x-auto'}>
      <div className={phone ? '' : 'min-w-[600px]'}>
        <ColumnHead columns={phone ? PHONE_COLUMNS : COLUMNS}>
          <div>{t('home.column.name')}</div>
          <div className="text-end">{t('home.column.new')}</div>
          <div className="text-end">{t(phone ? 'decks.lrn' : 'home.column.learn')}</div>
          <div className="text-end">{t('home.column.due')}</div>
          {!phone && <div>{t('home.column.maturity')}</div>}
          <div />
        </ColumnHead>
        {rows.map(({ deck, depth }) => (
          <DeckRow
            key={deck.id}
            deck={deck}
            depth={depth}
            selected={deck.id === selected}
            collapsed={collapsed.has(deck.id)}
            phone={phone}
            minute={minute}
            onToggle={() => onToggle(deck.id)}
            onOpen={() => onOpen(deck.id)}
          />
        ))}
      </div>
    </div>
  )
}
