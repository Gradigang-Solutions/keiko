import type { ProposalRow } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { splitOf } from '../split'
import type { Impact, ItemImpact } from '../types'
import { ItemView } from './ItemView'

/** A proposal's changes in order, a note split's first; or just the changes given, as they come. */
export function ItemList({
  proposal,
  impact,
  only,
  onBrowse,
  className,
}: {
  proposal: ProposalRow
  impact: Impact
  only?: readonly ItemImpact[]
  onBrowse: (query: string) => void
  className?: string
}) {
  const split = splitOf(impact)
  const pairs = only
    ? only.map((effect) => ({
        item: proposal.items.find((entry) => entry.itemId === effect.itemId),
        effect,
      }))
    : split.order(proposal.items).map((item) => ({
        item,
        effect: impact.items.find((entry) => entry.itemId === item.itemId),
      }))
  return (
    <ol className={cn('flex flex-col', className)}>
      {pairs.map(({ item, effect }, i) =>
        item && effect ? (
          <ItemView
            key={item.itemId}
            proposal={proposal}
            item={item}
            impact={effect}
            index={i}
            onBrowse={onBrowse}
            role={only ? undefined : split.role(item.itemId)}
          />
        ) : null,
      )}
    </ol>
  )
}
