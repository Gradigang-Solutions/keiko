import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useT } from '@/shared/hooks/i18n/useT'
import type { ItemImpact } from '../../../lib/types'
import { useToggle } from '../../../hooks/useProposal'
import { NoteChanges } from '../items/NoteChanges'
import { NoteEdit } from '../items/NoteEdit'
import { NoteField } from '../items/NoteField'

export function DeckNote({
  proposal,
  item,
  impact,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: ItemImpact
}) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const [editing, setEditing] = useState(false)
  const pending = proposal.status === 'pending'
  const rejected = item.status === 'rejected'
  const fields = impact.note?.after ?? []
  const tags = ((item.params as { tags?: unknown }).tags ?? []) as string[]
  if (editing)
    return (
      <ListRow as="li">
        <NoteEdit proposal={proposal} impact={impact} onDone={() => setEditing(false)} />
      </ListRow>
    )
  return (
    <ListRow as="li" className="flex gap-3 px-3.5 py-2.5">
      <Checkbox
        checked={!rejected}
        disabled={!pending}
        aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
        onCheckedChange={() => toggle(impact)}
        className="mt-1"
      />
      <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'opacity-50')}>
        {impact.note && impact.note.changed.length > 0 ? (
          <NoteChanges note={impact.note} />
        ) : (
          <>
            <NoteField
              files={impact.note?.files}
              source={fields[0] ?? ''}
              size="lead"
              tone="strong"
            />
            {fields
              .slice(1)
              .map((value, i) =>
                value ? (
                  <NoteField
                    key={i}
                    files={impact.note?.files}
                    source={value}
                    size="ui"
                    tone="muted"
                  />
                ) : null,
              )}
          </>
        )}
        {impact.error && <span className="text-ui text-red">{t('ask.impact.fails')}</span>}
        {tags.length > 0 && (
          <span dir="ltr" className="self-start font-mono text-caption text-ink-4">
            {tags.join(' ')}
          </span>
        )}
      </div>
      {pending && (
        <IconButton size="sm" label={t('ask.edit')} onClick={() => setEditing(true)}>
          <Pencil />
        </IconButton>
      )}
    </ListRow>
  )
}
