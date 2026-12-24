import type { ProposalRow } from '@keiko/core'
import { cn } from '@keiko/ui-web/lib/utils'
import { useMemo, useState } from 'react'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Section } from '@/shared/ui/panel/Section'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Impact } from '../../../lib/types'
import { startsOpen } from '../../../lib/deckItems'
import { DeckNotes } from './DeckNotes'

export function DeckCards({ proposal, impact }: { proposal: ProposalRow; impact: Impact }) {
  const t = useT()
  const [only, setOnly] = useState<'all' | 'unchecked'>('all')
  const items = useMemo(
    () => new Map(proposal.items.map((item) => [item.itemId, item])),
    [proposal.items],
  )
  const effects = useMemo(
    () => new Map(impact.items.map((item) => [item.itemId, item])),
    [impact.items],
  )
  const notes = impact.decks.flatMap((deck) => [...deck.added, ...deck.corrected])
  const unchecked = notes.filter((id) => items.get(id)?.status === 'rejected').length
  const count = { all: notes.length, unchecked }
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
                count: count[filter],
              })}
            </button>
          ))}
        </div>
      }
    >
      {(only === 'unchecked' ? unchecked : impact.decks.length) === 0 ? (
        <EmptyNote align="start">{t('ask.deck.noCards')}</EmptyNote>
      ) : (
        <div className={cn('flex flex-col', startsOpen(proposal.items) ? 'gap-5' : 'gap-3')}>
          {impact.decks.map((deck) => (
            <DeckNotes
              key={deck.deckId}
              proposal={proposal}
              deck={deck}
              items={items}
              effects={effects}
              uncheckedOnly={only === 'unchecked'}
            />
          ))}
        </div>
      )}
    </Section>
  )
}
