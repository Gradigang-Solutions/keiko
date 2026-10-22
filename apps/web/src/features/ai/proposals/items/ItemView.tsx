import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { useT } from '@/lib/i18n/useT'
import { CommandCall } from '../CommandCall'
import type { ItemImpact, SplitRole } from '../types'
import { useDetail, useHeadline } from '../useDescribe'
import { useToggle } from '../useProposal'
import { AffectedCards } from './AffectedCards'
import { ItemHeader } from './ItemHeader'
import { NoteEdit } from './NoteEdit'
import { NoteTags } from './NoteTags'

/** One change: a proposed note's fields, or what it does and the cards and notes it touches. */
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
  const headline = useHeadline()
  const detail = useDetail()
  const [editing, setEditing] = useState(false)
  const pending = proposal.status === 'pending'
  const fields = impact.note
  const rejected = item.status === 'rejected'
  const editable = pending && impact.kind === 'note' && !editing
  const note = detail(impact)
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
        <NoteEdit proposal={proposal} item={item} onDone={() => setEditing(false)} />
      ) : (
        <div className={cn(rejected && 'opacity-50')}>
          {fields?.before && (
            <div className="border-b border-line-soft px-4 py-2.5">
              <MarkdownView source={fields.before[0] ?? ''} size="lead" tone="struck" />
            </div>
          )}
          <div className="flex gap-3 px-4 py-2.5">
            <Checkbox
              checked={!rejected}
              disabled={!pending}
              aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
              onCheckedChange={() => toggle(item)}
              className="mt-1"
            />
            <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'line-through')}>
              {fields ? (
                <>
                  <MarkdownView source={fields.after[0] ?? ''} size="lead" tone="strong" />
                  {fields.after
                    .slice(1)
                    .map((value, i) =>
                      value ? <MarkdownView key={i} source={value} size="ui" tone="muted" /> : null,
                    )}
                </>
              ) : (
                <>
                  <span dir="auto" className="font-serif text-reading text-ink-1">
                    {headline(impact, '')}
                  </span>
                  {note && <span className="text-ui text-ink-3">{note}</span>}
                  {impact.error && (
                    <span className="text-ui text-red">{t('ask.impact.fails')}</span>
                  )}
                  {impact.text && (
                    <div className="mt-1 flex max-h-80 flex-col gap-2 overflow-y-auto rounded-md border border-line-soft bg-paper px-3.5 py-2.5">
                      {impact.text.before && (
                        <MarkdownView source={impact.text.before} size="ui" tone="struck" />
                      )}
                      <MarkdownView source={impact.text.after} size="lead" tone="strong" />
                    </div>
                  )}
                  {impact.kind === 'change' && <CommandCall item={item} titled={false} />}
                </>
              )}
            </div>
          </div>
          {!fields && impact.cards.total > 0 && <AffectedCards item={impact} onBrowse={onBrowse} />}
          {impact.notes.lines.length > 0 && <NoteTags item={impact} />}
        </div>
      )}
    </li>
  )
}
