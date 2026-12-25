import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { useState } from 'react'
import { ShowMore } from '@/shared/ui/buttons/ShowMore'
import { Pill } from '@/shared/ui/controls/Pill'
import { Panel } from '@/shared/ui/panel/Panel'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import type { DeckSection, ItemImpact } from '../../../lib/types'
import { DeckFields } from './DeckFields'
import { DeckNote } from './DeckNote'
import { startsOpen } from '../../../lib/deckItems'
import { FoldButton } from '../items/Fold'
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
  const t = useT()
  const run = useRun()
  const [limit, setLimit] = useState(PAGE)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? (uncheckedOnly || startsOpen(proposal.items))
  const notes = [...deck.added, ...deck.corrected]
  const whole = [
    ...(deck.itemId ? [deck.itemId] : []),
    ...notes.flatMap((id) => [id, ...(effects.get(id)?.merged ?? [])]),
  ]
  const included = whole.filter((id) => items.get(id)?.status === 'accepted').length
  const shown = uncheckedOnly ? notes.filter((id) => items.get(id)?.status === 'rejected') : notes
  if (uncheckedOnly && shown.length === 0) return null
  const page = shown.slice(0, limit)
  const all = included === whole.length
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5">
        <Checkbox
          checked={all ? true : included > 0 ? 'indeterminate' : false}
          disabled={proposal.status !== 'pending'}
          aria-label={t(all ? 'ask.deck.leaveOut' : 'ask.deck.putBack', { name: deck.name })}
          onCheckedChange={() =>
            run(all ? 'proposal.item.reject' : 'proposal.item.accept', {
              proposalId: proposal.id,
              itemIds: whole,
            })
          }
        />
        <FoldButton open={open} onToggle={() => setChosen(!open)}>
          <span dir="auto" className="min-w-0 text-body font-medium text-ink-1">
            {deck.parent && <span className="font-normal text-ink-4">{deck.parent}::</span>}
            {deck.name}
          </span>
        </FoldButton>
        <Pill mono caps tone={deck.new ? 'ok' : 'neutral'}>
          {t(deck.new ? 'ask.deck.newDeck' : 'ask.deck.existing')}
        </Pill>
        <span className="ms-auto text-meta text-ink-4 max-sm:ms-0 max-sm:w-full">
          {t('ask.deck.newCards', { count: deck.cards })}
          {!deck.new && ` · ${t('ask.deck.hasCards', { count: deck.existingCards })}`}
        </span>
      </div>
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
