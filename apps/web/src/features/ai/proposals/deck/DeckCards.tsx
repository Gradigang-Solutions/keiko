import type { ProposalItem, ProposalRow } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { ListRow } from '@/components/rows/ListRow'
import { useT } from '@/lib/i18n/useT'
import { NoteEdit } from '../items/NoteEdit'
import type { Impact } from '../types'
import { useToggle } from '../useProposal'
import { isCard } from './deckItems'

/** The proposed cards, all or only the unchecked ones. */
export function DeckCards({ proposal, impact }: { proposal: ProposalRow; impact: Impact }) {
  const t = useT()
  const [only, setOnly] = useState<'all' | 'unchecked'>('all')
  const notes = new Set(impact.items.filter(isCard).map((item) => item.itemId))
  const cards = proposal.items.filter((item) => notes.has(item.itemId))
  const unchecked = cards.filter((item) => item.status === 'rejected')
  const shown = only === 'all' ? cards : unchecked
  return (
    <Section
      title={t('ask.deck.cards')}
      heading="small"
      end={
        <div className="flex items-center gap-2">
          {(['all', 'unchecked'] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              className={cn(
                'rounded-full px-2.5 py-0.5 text-meta',
                only === filter ? 'bg-ink-1 text-surface' : 'text-ink-3 hover:bg-pane',
              )}
              onClick={() => setOnly(filter)}
            >
              {t(filter === 'all' ? 'ask.deck.all' : 'ask.deck.unchecked', {
                count: filter === 'all' ? cards.length : unchecked.length,
              })}
            </button>
          ))}
        </div>
      }
    >
      {shown.length === 0 ? (
        <EmptyNote align="start">{t('ask.deck.noCards')}</EmptyNote>
      ) : (
        <Panel as="ul" clip="hidden" size="sm">
          {shown.map((item) => (
            <CardRow
              key={item.itemId}
              proposal={proposal}
              item={item}
              impact={impact.items.find((entry) => entry.itemId === item.itemId)}
            />
          ))}
        </Panel>
      )}
    </Section>
  )
}

function CardRow({
  proposal,
  item,
  impact,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: Impact['items'][number] | undefined
}) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const [editing, setEditing] = useState(false)
  const pending = proposal.status === 'pending'
  const rejected = item.status === 'rejected'
  const fields = impact?.note?.after ?? []
  const tags = ((item.params as { tags?: unknown }).tags ?? []) as string[]
  if (editing)
    return (
      <ListRow as="li">
        <NoteEdit proposal={proposal} item={item} onDone={() => setEditing(false)} />
      </ListRow>
    )
  return (
    <ListRow as="li" className="flex gap-3 px-3.5 py-2.5">
      <Checkbox
        checked={!rejected}
        disabled={!pending}
        aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
        onCheckedChange={() => toggle(item)}
        className="mt-1"
      />
      <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'opacity-50')}>
        <MarkdownView source={fields[0] ?? ''} size="lead" tone="strong" />
        {fields
          .slice(1)
          .map((value, i) =>
            value ? <MarkdownView key={i} source={value} size="ui" tone="muted" /> : null,
          )}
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
