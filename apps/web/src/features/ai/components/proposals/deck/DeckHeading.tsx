import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Pill } from '@/shared/ui/controls/Pill'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import type { DeckSection } from '../../../lib/types'
import { FoldButton } from '../items/Fold'

export function DeckHeading({
  proposal,
  deck,
  whole,
  items,
  open,
  onToggle,
}: {
  proposal: ProposalRow
  deck: DeckSection
  whole: string[]
  items: ReadonlyMap<string, ProposalItem>
  open: boolean
  onToggle: () => void
}) {
  const t = useT()
  const run = useRun()
  const included = whole.filter((id) => items.get(id)?.status === 'accepted').length
  const all = included === whole.length
  return (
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
      <FoldButton open={open} onToggle={onToggle}>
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
  )
}
