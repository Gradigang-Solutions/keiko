import { Kbd } from '@keiko/ui-web/components/kbd'
import { Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useMinute } from '@/lib/read/useMinute'
import { useQuery } from '@/lib/read/useQuery'
import { useScreenKeys } from '@/lib/keys/useScreenKeys'
import { useStartReview } from '@/features/review'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { FilterField } from '@/components/forms/FilterField'
import { Panel } from '@/components/panel/Panel'
import { DeckTable } from './DeckTable'
import { deckRows } from './deckRows'

/** The Decks screen's list: a filter, then the deck tree with today's counts. Arrows move the selection. */
export function DeckList({ selected }: { selected: string | null }) {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const minute = useMinute()
  const decks = useQuery('deck.list', undefined, [minute])
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const input = useRef<HTMLInputElement>(null)
  const startReview = useStartReview()
  const rows = useMemo(
    () => (decks ? deckRows(decks, collapsed, filter) : []),
    [decks, collapsed, filter],
  )

  useUiAction('pageFilter.focus', () => input.current?.focus())
  const open = (id: string) => run('nav.deck.open', { deckId: id })
  const step = (by: number) => {
    const i = rows.findIndex((row) => row.deck.id === selected)
    const next = rows[i + by]
    if (next) open(next.deck.id)
  }
  useScreenKeys(
    'decks',
    {},
    {
      ArrowDown: () => step(1),
      ArrowUp: () => step(-1),
      Enter: () => {
        if (selected) void startReview({ scope: { kind: 'deck', deckId: selected } })
      },
    },
  )

  if (!decks) return null
  return (
    <Panel clip="hidden">
      <FilterField
        frame="bar"
        size="lg"
        inputRef={input}
        value={filter}
        label={t('decks.filter')}
        placeholder={t('decks.filter')}
        onChange={setFilter}
        end={
          <>
            {!phone && <Kbd>/</Kbd>}
            <span className="h-5 border-s border-line-soft" />
            <button
              type="button"
              className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-ui text-ink-3 hover:bg-pane hover:text-ink-1"
              onClick={(event) => {
                event.preventDefault()
                run('ui.import.open')
              }}
            >
              <Upload className="size-3.5" />
              {phone ? t('decks.importShort') : t('decks.import')}
            </button>
          </>
        }
      />
      <DeckTable
        rows={rows}
        selected={phone ? null : selected}
        collapsed={collapsed}
        phone={phone}
        minute={minute}
        onToggle={(id) =>
          setCollapsed((current) => {
            const next = new Set(current)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
          })
        }
        onOpen={open}
      />
      {rows.length === 0 && (
        <EmptyNote inset>{decks.length === 0 ? t('decks.none') : t('decks.noMatch')}</EmptyNote>
      )}
    </Panel>
  )
}
