import type { ProposalItem, ProposalRow } from '@keiko/core'
import { useState } from 'react'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { Panel } from '@/shared/ui/panel/Panel'
import type { DeckSection, ItemImpact } from '../../../lib/types'
import { DeckFields } from './DeckFields'
import { DeckHeading } from './DeckHeading'
import { DeckNote } from './DeckNote'
import { startsOpen } from '../../../lib/deckItems'
import { Problems } from '../items/Problems'

const PAGE = 50

export function DeckNotes({
  proposal,
  deck,
  items,
  effects,
  uncheckedOnly,
}: {
  proposal: ProposalRow
  deck: DeckSection
  items: ReadonlyMap<string, ProposalItem>
  effects: ReadonlyMap<string, ItemImpact>
  uncheckedOnly: boolean
}) {
  const [limit, setLimit] = useState(PAGE)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? (uncheckedOnly || startsOpen(proposal.items))
  const notes = [...deck.added, ...deck.corrected]
  const whole = [
    ...(deck.itemId ? [deck.itemId] : []),
    ...notes.flatMap((id) => [id, ...(effects.get(id)?.merged ?? [])]),
  ]
  const shown = uncheckedOnly ? notes.filter((id) => items.get(id)?.status === 'rejected') : notes
  if (uncheckedOnly && shown.length === 0) return null
  const page = shown.slice(0, limit)
  return (
    <section className="flex flex-col gap-2">
      <DeckHeading
        proposal={proposal}
        deck={deck}
        whole={whole}
        items={items}
        open={open}
        onToggle={() => setChosen(!open)}
      />
      {!open && <Problems items={whole.flatMap((id) => effects.get(id) ?? [])} />}
      {open && deck.itemId && (
        <DeckFields proposal={proposal} deck={{ ...deck, itemId: deck.itemId }} />
      )}
      {open && page.length > 0 && (
        <Panel as="ul" clip="hidden" size="sm">
          {page.map((id) => {
            const [item, impact] = [items.get(id), effects.get(id)]
            return item && impact ? (
              <DeckNote key={id} proposal={proposal} item={item} impact={impact} />
            ) : null
          })}
        </Panel>
      )}
      {open && (
        <ShowMore
          pages={{
            rows: page,
            total: shown.length,
            more: shown.length > limit,
            showMore: () => setLimit(limit + PAGE),
          }}
        />
      )}
    </section>
  )
}
