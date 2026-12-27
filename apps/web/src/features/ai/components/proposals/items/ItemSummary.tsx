import type { ProposalItem, ProposalRow } from '@keiko/core'
import { MarkdownView } from '@/shared/ui/MarkdownView'
import { useT } from '@/shared/hooks/i18n/useT'
import type { ItemImpact } from '../../../lib/types'
import { useDetail, useHeadline } from '../../../hooks/useDescribe'
import { NoteChanges } from './NoteChanges'
import { NoteFields } from './NoteFields'
import { TypeChange } from './TypeChange'

export function ItemSummary({
  proposal,
  item,
  impact,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: ItemImpact
}) {
  const t = useT()
  const headline = useHeadline()
  const detail = useDetail()
  const { note } = impact
  if (note)
    return note.changed.length > 0 ? <NoteChanges note={note} /> : <NoteFields note={note} />
  const described = detail(impact)
  return (
    <>
      <span dir="auto" className="font-serif text-reading text-ink-1">
        {headline(impact, '')}
      </span>
      {described && <span className="text-ui text-ink-3">{described}</span>}
      {impact.error && <span className="text-ui text-red">{t('ask.impact.fails')}</span>}
      {impact.text && (
        <div className="mt-1 flex max-h-80 flex-col gap-2 overflow-y-auto rounded-md border border-line-soft bg-paper px-3.5 py-2.5">
          {impact.text.before && (
            <MarkdownView source={impact.text.before} size="ui" tone="struck" />
          )}
          <MarkdownView source={impact.text.after} size="lead" tone="strong" />
        </div>
      )}
      <TypeChange proposal={proposal} item={item} impact={impact} />
    </>
  )
}
