import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import type { ItemImpact, SplitRole } from '../../../lib/types'
import { useToggle } from '../../../hooks/useProposal'
import { AffectedCards } from './AffectedCards'
import { ItemHeader } from './ItemHeader'
import { ItemSummary } from './ItemSummary'
import { NoteEdit } from './NoteEdit'
import { NoteTags } from './NoteTags'

export function ItemView({
  proposal,
  item,
  impact,
  index,
  onBrowse,
  role,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: ItemImpact
  index: number
  onBrowse: (query: string) => void
  role?: SplitRole | undefined
}) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const [editing, setEditing] = useState(false)
  const pending = proposal.status === 'pending'
  const rejected = item.status === 'rejected'
  const editable = pending && impact.kind === 'note' && !editing
  return (
    <li
      className={cn(
        'shrink-0 overflow-hidden rounded-lg border border-line bg-surface',
        role === 'part' && 'ms-6',
      )}
    >
      <ItemHeader
        proposal={proposal}
        item={item}
        impact={impact}
        index={index}
        role={role}
        onEdit={editable ? () => setEditing(true) : null}
      />
      {editing ? (
        <NoteEdit proposal={proposal} impact={impact} onDone={() => setEditing(false)} />
      ) : (
        <div className={cn(rejected && 'opacity-50')}>
          <div className="flex gap-3 px-4 py-2.5">
            <Checkbox
              checked={!rejected}
              disabled={!pending}
              aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
              onCheckedChange={() => toggle(impact)}
              className="mt-1"
            />
            <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'line-through')}>
              <ItemSummary proposal={proposal} item={item} impact={impact} />
            </div>
          </div>
          {!impact.note && impact.cards.total > 0 && (
            <AffectedCards item={impact} onBrowse={onBrowse} />
          )}
          {impact.notes.lines.length > 0 && <NoteTags item={impact} />}
        </div>
      )}
    </li>
  )
}
