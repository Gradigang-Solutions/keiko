import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Check, CornerDownRight, Pencil, X } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'
import type { ItemImpact, SplitRole } from '../types'
import { useToggle } from '../useProposal'
import { KindTag } from './KindTag'

/** A change's number and kind, with edit, and keep or leave out while it's pending. */
export function ItemHeader({
  proposal,
  item,
  impact,
  index,
  role,
  onEdit,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: ItemImpact
  index: number
  role: SplitRole | undefined
  /** Absent when the change can't be edited (now). */
  onEdit: (() => void) | null
}) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const rejected = item.status === 'rejected'
  return (
    <div className="flex items-center gap-2.5 border-b border-line-soft px-3.5 py-2 text-ui">
      {role === 'part' ? (
        <CornerDownRight className="size-3.5 text-ink-4 rtl:-scale-x-100" />
      ) : (
        <span className="font-mono text-ink-4">{index + 1}</span>
      )}
      <KindTag item={impact} role={role} />
      <span className="flex-1" />
      {onEdit && (
        <Button variant="outline" size="xs" onClick={onEdit}>
          <Pencil />
          {t('ask.edit')}
        </Button>
      )}
      {proposal.status === 'pending' && (
        <Button variant="outline" size="xs" onClick={() => toggle(item)}>
          {rejected ? <Check /> : <X />}
          {t(rejected ? 'ask.include' : 'ask.reject')}
        </Button>
      )}
    </div>
  )
}
