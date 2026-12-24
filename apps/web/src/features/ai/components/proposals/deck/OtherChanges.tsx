import type { ProposalRow } from '@keiko/core'
import { useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { startsOpen } from '../../../lib/deckItems'
import type { Impact, ItemImpact } from '../../../lib/types'
import { FoldButton } from '../items/Fold'
import { ItemList } from '../items/ItemList'
import { Problems } from '../items/Problems'

export function OtherChanges({
  proposal,
  impact,
  items,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  items: readonly ItemImpact[]
  onBrowse: (query: string) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(() => startsOpen(proposal.items))
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2.5 px-3.5">
        <FoldButton open={open} onToggle={() => setOpen(!open)}>
          <span className="text-body font-medium text-ink-1">{t('ask.deck.otherChanges')}</span>
        </FoldButton>
        <span className="ms-auto text-meta text-ink-4">
          {t('ask.changes', { count: items.length })}
        </span>
      </div>
      {open ? (
        <ItemList
          proposal={proposal}
          impact={impact}
          only={items}
          onBrowse={onBrowse}
          className="gap-2.5"
        />
      ) : (
        <Problems items={items} />
      )}
    </section>
  )
}
